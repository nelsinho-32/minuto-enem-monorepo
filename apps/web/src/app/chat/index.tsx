import React from 'react';
import {
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { useChatStyles } from '@/features/chat/chat.styles';
import { getRoleBadge } from '@/features/chat/chat.types';
import { useChatController } from '@/features/chat/useChatController';
import { ChatSidebarOrRooms } from '@/features/chat/ChatSidebarOrRooms';
import { ChatMessagesView, ForumOptInCard } from '@/features/chat/ChatMessagesView';
import { ChatModals } from '@/features/chat/ChatModals';

export default function UserChatsAndForumScreen() {
  const styles = useChatStyles();
  const router = useRouter();
  const params = useLocalSearchParams<{
    subject?: string;
    topic?: string;
    category?: string;
    tab?: string;
  }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const insets = useSafeAreaInsets();

  const chat = useChatController({
    subject: params.subject,
    topic: params.topic,
    category: params.category,
    tab: params.tab,
  });

  const renderRoomsSidebar = (fullWidthMode = false) => (
    <ChatSidebarOrRooms
      styles={styles}
      isWide={isWide}
      fullWidthMode={fullWidthMode}
      activeRoom={chat.activeRoom}
      roleFilter={chat.roleFilter}
      onChangeRoleFilter={chat.setRoleFilter}
      userSearchQuery={chat.userSearchQuery}
      onChangeSearchQuery={chat.setUserSearchQuery}
      colleagueContacts={chat.colleagueContacts}
      teacherContacts={chat.teacherContacts}
      coordinationContacts={chat.coordinationContacts}
      filteredClassrooms={chat.filteredClassrooms}
      addedColleagueIds={chat.addedColleagueIds}
      isSearchingUsers={chat.isSearchingUsers}
      onSelectRoom={chat.handleSelectRoom}
      onStartDirect={chat.handleStartDirect}
      onToggleAddColleague={chat.handleToggleAddColleague}
    />
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* CABEÇALHO PRINCIPAL */}
      <View style={styles.topHeader}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <FontAwesome5 name="arrow-left" size={16} color="#1E293B" />
        </TouchableOpacity>

        {!isWide && chat.mainTab === 'CHATS' && (
          <TouchableOpacity
            style={styles.roomsToggleBtn}
            onPress={() => chat.setMobileShowRooms((prev) => !prev)}
            activeOpacity={0.8}
          >
            <FontAwesome5
              name={chat.mobileShowRooms ? 'comments' : 'users'}
              size={13}
              color="#0284C7"
            />
            <Text style={styles.roomsToggleText}>
              {chat.mobileShowRooms ? 'Ver Chat' : 'Contatos'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.topHeaderTitle} numberOfLines={1}>
            {chat.mainTab === 'FORUM'
              ? 'Fórum de Estudantes ENEM'
              : chat.activeRoom?.name || 'Conversas & Turmas'}
          </Text>
          <Text style={styles.topHeaderSub} numberOfLines={1}>
            {chat.mainTab === 'FORUM'
              ? 'Comunidade opcional • Dúvidas, macetes e debates de questões'
              : chat.activeRoom?.type === 'CLASSROOM'
              ? 'Chat da sua turma com colegas e professor'
              : chat.activeRoom?.peer
              ? `${getRoleBadge(chat.activeRoom.peer.role).label} • ${chat.activeRoom.peer.email}`
              : 'Converse com seus colegas, professores e escola'}
          </Text>
        </View>

        {chat.mainTab === 'FORUM' && chat.hasJoinedForum ? (
          <TouchableOpacity
            style={styles.leaveForumBtn}
            onPress={chat.handleLeaveForum}
            activeOpacity={0.75}
          >
            <FontAwesome5 name="sign-out-alt" size={11} color="#DC2626" />
            <Text style={styles.leaveForumText}>Sair do Fórum</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => chat.setIsNewDmOpen(true)}
            activeOpacity={0.7}
          >
            <FontAwesome5 name="user-plus" size={14} color="#0284C7" />
          </TouchableOpacity>
        )}
      </View>

      {/* SELETOR DE MODO: MEUS CHATS (PADRÃO) vs FÓRUM OPCIONAL */}
      <View style={styles.modeTabsBar}>
        <TouchableOpacity
          style={[
            styles.modeTabBtn,
            chat.mainTab === 'CHATS' && styles.modeTabBtnActive,
          ]}
          onPress={() => chat.setMainTab('CHATS')}
          activeOpacity={0.85}
        >
          <FontAwesome5
            name="user-friends"
            size={13}
            color={chat.mainTab === 'CHATS' ? '#0284C7' : '#64748B'}
          />
          <Text
            style={[
              styles.modeTabText,
              chat.mainTab === 'CHATS' && styles.modeTabTextActive,
            ]}
          >
            Colegas, Professores & Escola
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.modeTabBtn,
            chat.mainTab === 'FORUM' && styles.modeTabBtnActiveForum,
          ]}
          onPress={() => chat.setMainTab('FORUM')}
          activeOpacity={0.85}
        >
          <FontAwesome5
            name="comments"
            size={13}
            color={chat.mainTab === 'FORUM' ? '#7C3AED' : '#64748B'}
          />
          <Text
            style={[
              styles.modeTabText,
              chat.mainTab === 'FORUM' && { color: '#7C3AED', fontWeight: '800' },
            ]}
          >
            Fórum de Estudantes
          </Text>
          <View
            style={[
              styles.forumStatusBadge,
              chat.hasJoinedForum
                ? { backgroundColor: '#DCFCE7' }
                : { backgroundColor: '#F1F5F9' },
            ]}
          >
            <Text
              style={[
                styles.forumStatusBadgeText,
                { color: chat.hasJoinedForum ? '#16A34A' : '#64748B' },
              ]}
            >
              {chat.hasJoinedForum ? 'Participando' : 'Opcional'}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {chat.mainTab === 'FORUM' && !chat.hasJoinedForum ? (
        <ForumOptInCard
          styles={styles}
          onJoinForum={chat.handleJoinForum}
          onBackToPrivate={() => chat.setMainTab('CHATS')}
        />
      ) : (
        <View style={styles.mainContainer}>
          {chat.mainTab === 'CHATS' &&
            (isWide || chat.mobileShowRooms) &&
            renderRoomsSidebar(false)}

          {(isWide || !chat.mobileShowRooms || chat.mainTab === 'FORUM') && (
            <ChatMessagesView
              styles={styles}
              isWide={isWide}
              topInset={insets.top}
              bottomInset={insets.bottom}
              isKeyboardVisible={chat.isKeyboardVisible}
              currentUserId={chat.user?.id}
              mainTab={chat.mainTab}
              forumTopicFilter={chat.forumTopicFilter}
              onChangeForumTopicFilter={chat.setForumTopicFilter}
              activeRoom={chat.activeRoom}
              messages={chat.messages}
              isLoadingRooms={chat.isLoadingRooms}
              isLoadingMessages={chat.isLoadingMessages}
              isSending={chat.isSending}
              typingUser={chat.typingUser}
              inputText={chat.inputText}
              selectedCategory={chat.selectedCategory}
              subjectTag={chat.subjectTag}
              flatListRef={chat.flatListRef}
              onSelectCategory={chat.setSelectedCategory}
              onClearSubjectTag={() => chat.setSubjectTag('')}
              onChangeText={chat.handleTextChange}
              onSend={chat.handleSend}
              onToggleLike={chat.toggleLike}
              onScrollToBottom={chat.scrollToBottom}
              fallbackInlineRoomsList={renderRoomsSidebar(true)}
            />
          )}
        </View>
      )}

      <ChatModals
        styles={styles}
        isNewDmOpen={chat.isNewDmOpen}
        onCloseNewDm={() => chat.setIsNewDmOpen(false)}
        roleFilter={chat.roleFilter}
        onChangeRoleFilter={chat.setRoleFilter}
        userSearchQuery={chat.userSearchQuery}
        onChangeSearchQuery={chat.setUserSearchQuery}
        isSearchingUsers={chat.isSearchingUsers}
        filteredDirectoryUsers={chat.filteredDirectoryUsers}
        onStartDirect={chat.handleStartDirect}
      />
    </SafeAreaView>
  );
}
