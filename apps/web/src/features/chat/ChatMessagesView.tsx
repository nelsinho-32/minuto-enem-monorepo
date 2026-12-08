import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import type { ChatStyles } from './chat.styles';
import {
  CATEGORIES,
  formatMessageTime,
  getRoleBadge,
  type ChatCategory,
  type ChatMainTab,
  type ChatMessageItem,
  type ChatRoomItem,
} from './chat.types';

export interface ForumOptInCardProps {
  styles: ChatStyles;
  onJoinForum: () => void;
  onBackToPrivate: () => void;
}

export function ForumOptInCard({
  styles,
  onJoinForum,
  onBackToPrivate,
}: ForumOptInCardProps) {
  return (
    <View style={styles.forumOptInContainer}>
      <View style={styles.forumOptInCard}>
        <View style={styles.forumOptInIconCircle}>
          <FontAwesome5 name="users" size={30} color="#7C3AED" />
        </View>
        <Text style={styles.forumOptInTitle}>
          Fórum Aberto da Comunidade ENEM
        </Text>
        <Text style={styles.forumOptInDesc}>
          Este é um espaço opcional em formato de fórum onde estudantes e professores de toda a plataforma trocam macetes de prova, tiram dúvidas de matérias e discutem questões do ENEM.
        </Text>

        <View style={styles.forumPerksList}>
          <View style={styles.forumPerkRow}>
            <FontAwesome5 name="check-circle" size={14} color="#16A34A" />
            <Text style={styles.forumPerkText}>
              Tópicos organizados por Dúvidas, Macetes e Questões
            </Text>
          </View>
          <View style={styles.forumPerkRow}>
            <FontAwesome5 name="check-circle" size={14} color="#16A34A" />
            <Text style={styles.forumPerkText}>
              Participação 100% opcional — você pode entrar e sair quando quiser
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.joinForumBtn}
          onPress={onJoinForum}
          activeOpacity={0.85}
        >
          <FontAwesome5 name="door-open" size={14} color="#FFF" />
          <Text style={styles.joinForumBtnText}>
            Quero Participar do Fórum
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.backToPrivateBtn}
          onPress={onBackToPrivate}
        >
          <Text style={styles.backToPrivateText}>
            Continuar apenas nos meus chats privados e de turma
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export interface ChatMessagesViewProps {
  styles: ChatStyles;
  isWide: boolean;
  topInset: number;
  bottomInset: number;
  isKeyboardVisible: boolean;
  currentUserId?: string;
  mainTab: ChatMainTab;
  forumTopicFilter: 'ALL' | ChatCategory;
  onChangeForumTopicFilter: (filter: 'ALL' | ChatCategory) => void;
  activeRoom: ChatRoomItem | null;
  messages: ChatMessageItem[];
  isLoadingRooms: boolean;
  isLoadingMessages: boolean;
  isSending: boolean;
  typingUser: string | null;
  inputText: string;
  selectedCategory: ChatCategory;
  subjectTag: string;
  flatListRef: React.RefObject<FlatList<ChatMessageItem> | null>;
  onSelectCategory: (cat: ChatCategory) => void;
  onClearSubjectTag: () => void;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onToggleLike: (messageId: string) => void;
  onScrollToBottom: (animated?: boolean) => void;
  fallbackInlineRoomsList: React.ReactNode;
}

export function ChatMessagesView({
  styles,
  isWide,
  topInset,
  bottomInset,
  isKeyboardVisible,
  currentUserId,
  mainTab,
  forumTopicFilter,
  onChangeForumTopicFilter,
  activeRoom,
  messages,
  isLoadingRooms,
  isLoadingMessages,
  isSending,
  typingUser,
  inputText,
  selectedCategory,
  subjectTag,
  flatListRef,
  onSelectCategory,
  onClearSubjectTag,
  onChangeText,
  onSend,
  onToggleLike,
  onScrollToBottom,
  fallbackInlineRoomsList,
}: ChatMessagesViewProps) {
  const renderMessage = ({ item }: { item: ChatMessageItem }) => {
    const isMe = item.senderId === currentUserId;
    const roleBadge = getRoleBadge(item.senderRole);
    const catInfo =
      CATEGORIES.find((c) => c.key === item.category) || CATEGORIES[0];

    return (
      <View
        style={[
          styles.msgRow,
          isMe ? styles.msgRowMe : styles.msgRowOther,
        ]}
      >
        <View
          style={[
            styles.msgBubble,
            isMe ? styles.msgBubbleMe : styles.msgBubbleOther,
            {
              borderColor: catInfo.color,
              borderWidth: 2,
              borderLeftWidth: 6,
            },
          ]}
        >
          <View style={styles.msgHeader}>
            <Text style={[styles.msgSender, isMe && { color: '#E0F2FE' }]}>
              {isMe ? 'Você' : item.senderName}
            </Text>
            {!isMe && (
              <View
                style={[styles.rolePill, { backgroundColor: roleBadge.bg }]}
              >
                <Text
                  style={[styles.rolePillText, { color: roleBadge.color }]}
                >
                  {roleBadge.label}
                </Text>
              </View>
            )}
            <View
              style={[
                styles.catPill,
                {
                  backgroundColor: isMe
                    ? 'rgba(255,255,255,0.22)'
                    : catInfo.bg,
                  borderWidth: 1,
                  borderColor: isMe ? 'rgba(255,255,255,0.45)' : catInfo.color,
                },
              ]}
            >
              <FontAwesome5
                name={catInfo.icon}
                size={9}
                color={isMe ? '#FFFFFF' : catInfo.color}
              />
              <Text
                style={[
                  styles.catPillText,
                  { color: isMe ? '#FFF' : catInfo.color },
                ]}
              >
                {catInfo.label}
              </Text>
            </View>
            {item.subjectTag ? (
              <View
                style={[
                  styles.catPill,
                  {
                    backgroundColor: isMe
                      ? 'rgba(255,255,255,0.2)'
                      : '#F3E8FF',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.catPillText,
                    { color: isMe ? '#FFF' : '#7C3AED' },
                  ]}
                >
                  #{item.subjectTag}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.msgText, isMe && { color: '#FFFFFF' }]}>
            {item.content}
          </Text>

          <View style={styles.msgFooter}>
            <TouchableOpacity
              style={styles.likeBtn}
              onPress={() => onToggleLike(item.id)}
              activeOpacity={0.7}
            >
              <FontAwesome5
                name="thumbs-up"
                solid={item.likedByMe}
                size={11}
                color={
                  isMe
                    ? '#E0F2FE'
                    : item.likedByMe
                    ? '#0284C7'
                    : '#94A3B8'
                }
              />
              {item.likesCount > 0 && (
                <Text
                  style={[
                    styles.likeCount,
                    isMe && { color: '#E0F2FE' },
                    !isMe && item.likedByMe && { color: '#0284C7' },
                  ]}
                >
                  {item.likesCount}
                </Text>
              )}
            </TouchableOpacity>
            <Text style={[styles.msgTime, isMe && { color: '#BAE6FD' }]}>
              {formatMessageTime(item.createdAt)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.chatPane}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? topInset + 108 : 24}
    >
      {mainTab === 'FORUM' && (
        <View style={styles.forumFilterBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}
          >
            <TouchableOpacity
              style={[
                styles.forumFilterChip,
                forumTopicFilter === 'ALL' && styles.forumFilterChipActive,
              ]}
              onPress={() => onChangeForumTopicFilter('ALL')}
            >
              <Text
                style={[
                  styles.forumFilterChipText,
                  forumTopicFilter === 'ALL' && { color: '#FFF' },
                ]}
              >
                Todos os Tópicos
              </Text>
            </TouchableOpacity>
            {CATEGORIES.map((c) => {
              const active = forumTopicFilter === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={[
                    styles.forumFilterChip,
                    active && { backgroundColor: c.color },
                  ]}
                  onPress={() => {
                    onChangeForumTopicFilter(c.key);
                    onSelectCategory(c.key);
                  }}
                >
                  <FontAwesome5
                    name={c.icon}
                    size={10}
                    color={active ? '#FFF' : c.color}
                  />
                  <Text
                    style={[
                      styles.forumFilterChipText,
                      active && { color: '#FFF' },
                    ]}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {mainTab === 'CHATS' && !activeRoom ? (
        isWide ? (
          <View style={styles.emptyChatBox}>
            <View style={styles.emptyChatCircle}>
              <FontAwesome5 name="user-friends" size={28} color="#0284C7" />
            </View>
            <Text style={styles.emptyChatTitle}>
              Selecione alguém na lista ao lado
            </Text>
            <Text style={styles.emptyChatSub}>
              Filtre por Colegas, Professores, Coordenação ou Turmas na barra lateral e clique direto na pessoa para conversar.
            </Text>
          </View>
        ) : (
          fallbackInlineRoomsList
        )
      ) : isLoadingRooms || (isLoadingMessages && messages.length === 0) ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#0284C7" />
          <Text style={styles.loadingText}>Carregando mensagens...</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.messagesListContent}
          onContentSizeChange={() => onScrollToBottom(false)}
          ListEmptyComponent={
            <View style={styles.emptyChatBox}>
              <View style={styles.emptyChatCircle}>
                <FontAwesome5 name="comments" size={28} color="#0284C7" />
              </View>
              <Text style={styles.emptyChatTitle}>
                Envie a primeira mensagem!
              </Text>
              <Text style={styles.emptyChatSub}>
                {mainTab === 'FORUM'
                  ? 'Publique uma dúvida, um macete ou uma questão para debater no fórum.'
                  : `Inicie sua conversa em "${activeRoom?.name}".`}
              </Text>
            </View>
          }
        />
      )}

      {typingUser && (
        <View style={styles.typingBar}>
          <Text style={styles.typingText}>
            {typingUser} está digitando...
          </Text>
        </View>
      )}

      {activeRoom && (
        <View
          style={[
            styles.composerContainer,
            {
              paddingBottom: isKeyboardVisible
                ? 10
                : Math.max(bottomInset, 12),
            },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryBar}
          >
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.key;
              return (
                <TouchableOpacity
                  key={cat.key}
                  style={[
                    styles.catChip,
                    active && {
                      backgroundColor: cat.bg,
                      borderColor: cat.color,
                    },
                  ]}
                  onPress={() => onSelectCategory(cat.key)}
                >
                  <FontAwesome5
                    name={cat.icon}
                    size={10}
                    color={active ? cat.color : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.catChipText,
                      active && {
                        color: cat.color,
                        fontWeight: '800',
                      },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {subjectTag ? (
              <TouchableOpacity
                style={[
                  styles.catChip,
                  {
                    backgroundColor: '#F3E8FF',
                    borderColor: '#8B5CF6',
                  },
                ]}
                onPress={onClearSubjectTag}
              >
                <Text
                  style={[
                    styles.catChipText,
                    { color: '#7C3AED', fontWeight: '700' },
                  ]}
                >
                  #{subjectTag} ×
                </Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.textInput}
              placeholder={
                mainTab === 'FORUM'
                  ? 'Publicar no Fórum de Estudantes...'
                  : `Mensagem para ${activeRoom.name}...`
              }
              placeholderTextColor="#94A3B8"
              value={inputText}
              onChangeText={onChangeText}
              onFocus={() => {
                setTimeout(() => {
                  onScrollToBottom(true);
                }, 160);
              }}
              multiline
              maxLength={2000}
              onSubmitEditing={Platform.OS === 'web' ? onSend : undefined}
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                (!inputText.trim() || isSending) && { opacity: 0.5 },
              ]}
              onPress={onSend}
              disabled={!inputText.trim() || isSending}
              activeOpacity={0.8}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <FontAwesome5 name="paper-plane" size={15} color="#FFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
