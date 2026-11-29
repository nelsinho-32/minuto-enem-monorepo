import { useThemedStyles } from '@/hooks/use-theme';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { io, Socket } from 'socket.io-client';
import { safeAsyncStorage as AsyncStorage } from '@/services/safeStorage';
import { BASE_URL } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import {
  useChatStore,
  type ChatCategory,
  type ChatMessageItem,
  type ChatRoomItem,
  type ChatUserOption,
} from '@/store/useChatStore';

const FORUM_OPT_IN_KEY = '@minuto_enem:forum_opt_in_v1';
const ADDED_COLLEAGUES_KEY = '@minuto_enem:added_colleagues_v1';

const CATEGORIES: Array<{
  key: ChatCategory;
  label: string;
  color: string;
  bg: string;
  icon: string;
}> = [
  { key: 'GERAL', label: 'Geral', color: '#475569', bg: '#F1F5F9', icon: 'comments' },
  { key: 'DUVIDA', label: 'Dúvida', color: '#D97706', bg: '#FEF3C7', icon: 'question-circle' },
  { key: 'MACETE', label: 'Macete', color: '#16A34A', bg: '#DCFCE7', icon: 'lightbulb' },
  { key: 'QUESTAO', label: 'Questão', color: '#0284C7', bg: '#E0F2FE', icon: 'book-open' },
];

type RoleFilter = 'ALL' | 'STUDENT' | 'TEACHER' | 'SCHOOL' | 'CLASSROOM';

const ROLE_FILTER_TABS: Array<{
  key: RoleFilter;
  label: string;
  icon: string;
}> = [
  { key: 'ALL', label: 'Todos', icon: 'layer-group' },
  { key: 'STUDENT', label: 'Colegas', icon: 'user-graduate' },
  { key: 'TEACHER', label: 'Professores', icon: 'chalkboard-teacher' },
  { key: 'SCHOOL', label: 'Coordenação', icon: 'user-shield' },
  { key: 'CLASSROOM', label: 'Turmas', icon: 'graduation-cap' },
];

function getRoleBadge(role?: string) {
  switch (role) {
    case 'TEACHER':
      return { label: 'Professor(a)', bg: '#DBEAFE', color: '#1D4ED8', icon: 'chalkboard-teacher' };
    case 'SCHOOL':
      return { label: 'Escola', bg: '#F3E8FF', color: '#7E22CE', icon: 'school' };
    case 'ADMIN':
      return { label: 'Coordenação', bg: '#FEE2E2', color: '#B91C1C', icon: 'user-shield' };
    default:
      return { label: 'Colega', bg: '#DCFCE7', color: '#15803D', icon: 'user-graduate' };
  }
}

function formatMessageTime(isoDate: string) {
  try {
    const d = new Date(isoDate);
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function UserChatsAndForumScreen() {
  const styles = useThemedStyles(baseStyles);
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
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        setIsKeyboardVisible(true);
        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 120);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setIsKeyboardVisible(false);
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const user = useUserStore((s) => s.user);
  const token = useUserStore((s) => s.token);
  const {
    globalRoom,
    classroomRooms,
    directRooms,
    activeRoomId,
    messagesByRoom,
    isLoadingRooms,
    isLoadingMessages,
    isSending,
    fetchRooms,
    setActiveRoomId,
    sendMessage,
    appendIncomingMessage,
    updateMessageLikes,
    toggleLike,
    startDirectChat,
    searchUsers,
  } = useChatStore();

  // Aba principal: 'CHATS' (Colegas, Professores, Escola e Turmas) vs 'FORUM' (Fórum opcional)
  const [mainTab, setMainTab] = useState<'CHATS' | 'FORUM'>(
    params.tab === 'FORUM' ? 'FORUM' : 'CHATS'
  );
  const [hasJoinedForum, setHasJoinedForum] = useState<boolean>(false);
  const [forumTopicFilter, setForumTopicFilter] = useState<'ALL' | ChatCategory>('ALL');

  const [inputText, setInputText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ChatCategory>(
    params.category === 'DUVIDA' || params.subject ? 'DUVIDA' : 'GERAL'
  );
  const [subjectTag, setSubjectTag] = useState(params.subject || '');
  const [mobileShowRooms, setMobileShowRooms] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  // Diretório de contatos (Colegas, Professores e Escola)
  const [isNewDmOpen, setIsNewDmOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [directoryUsers, setDirectoryUsers] = useState<ChatUserOption[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [addedColleagueIds, setAddedColleagueIds] = useState<string[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const flatListRef = useRef<FlatList<ChatMessageItem>>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Carrega decisão local do usuário sobre participar do Fórum e lista de colegas adicionados
  useEffect(() => {
    AsyncStorage.getItem(FORUM_OPT_IN_KEY)
      .then((val) => {
        if (val === 'true') setHasJoinedForum(true);
      })
      .catch(() => {});

    AsyncStorage.getItem(ADDED_COLLEAGUES_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setAddedColleagueIds(parsed);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleAddColleague = async (targetUserId: string) => {
    setAddedColleagueIds((prev) => {
      const exists = prev.includes(targetUserId);
      const next = exists
        ? prev.filter((id) => id !== targetUserId)
        : [...prev, targetUserId];
      AsyncStorage.setItem(ADDED_COLLEAGUES_KEY, JSON.stringify(next)).catch(
        () => {}
      );
      return next;
    });
  };

  const handleJoinForum = async () => {
    setHasJoinedForum(true);
    try {
      await AsyncStorage.setItem(FORUM_OPT_IN_KEY, 'true');
    } catch {}
    await fetchRooms();
    setActiveRoomId(globalRoom?.id || 'global');
  };

  const handleLeaveForum = async () => {
    setHasJoinedForum(false);
    try {
      await AsyncStorage.setItem(FORUM_OPT_IN_KEY, 'false');
    } catch {}
    const firstPrivate = directRooms[0] || classroomRooms[0];
    if (firstPrivate) {
      setActiveRoomId(firstPrivate.id);
    }
    setMainTab('CHATS');
  };

  // Carrega salas e contatos iniciais
  useEffect(() => {
    if (user?.id) {
      fetchRooms();
      searchUsers('').then((list) => setDirectoryUsers(list));
    }
  }, [user?.id, fetchRooms, searchUsers]);

  // Preenche dúvida se veio de uma aula específica
  useEffect(() => {
    if (params.topic && !inputText) {
      setInputText(`Olá! Estou estudando "${params.topic}" e tenho uma dúvida: `);
    }
  }, [params.topic]);

  // Quando alterna entre 'CHATS' e 'FORUM', ajusta a sala ativa
  useEffect(() => {
    if (mainTab === 'FORUM') {
      if (hasJoinedForum && globalRoom?.id && activeRoomId !== globalRoom.id) {
        setActiveRoomId(globalRoom.id);
      }
    } else {
      if (activeRoomId === globalRoom?.id) {
        const nextRoom = directRooms[0] || classroomRooms[0];
        if (nextRoom) setActiveRoomId(nextRoom.id);
      }
    }
  }, [mainTab, hasJoinedForum, globalRoom?.id]);

  // Conexão Socket.IO em tempo real autenticada com JWT
  useEffect(() => {
    if (!user?.id || !token) return;

    const socket = io(BASE_URL, {
      transports: ['websocket', 'polling'],
      auth: { token },
      reconnectionAttempts: 10,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      const currentRoom = useChatStore.getState().activeRoomId;
      if (currentRoom) {
        socket.emit('chat:join_room', { roomId: currentRoom });
      }
    });

    socket.on('chat:new_message', (msg: ChatMessageItem) => {
      appendIncomingMessage(msg);
    });

    socket.on(
      'chat:message_liked',
      (payload: { messageId: string; likesCount: number }) => {
        updateMessageLikes(payload.messageId, payload.likesCount);
      }
    );

    socket.on(
      'chat:user_typing',
      (payload: { roomId: string; userName: string; isTyping: boolean }) => {
        if (payload.roomId === useChatStore.getState().activeRoomId) {
          setTypingUser(payload.isTyping ? payload.userName : null);
        }
      }
    );

    socket.on('chat:error', (payload: { error?: string }) => {
      if (payload?.error) {
        console.warn('[Chat Socket Error]:', payload.error);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id, token, appendIncomingMessage, updateMessageLikes]);

  // Entra e sai da sala ativa via Socket.IO
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !activeRoomId) return;

    setTypingUser(null);
    socket.emit('chat:join_room', { roomId: activeRoomId });

    return () => {
      socket.emit('chat:leave_room', { roomId: activeRoomId });
    };
  }, [activeRoomId]);

  // Busca usuários no modal/diretório
  useEffect(() => {
    let active = true;
    setIsSearchingUsers(true);
    const timer = setTimeout(async () => {
      const results = await searchUsers(userSearchQuery);
      if (active) {
        setDirectoryUsers(results);
        setIsSearchingUsers(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [userSearchQuery, searchUsers]);

  const filteredDirectoryUsers = useMemo(() => {
    if (roleFilter === 'ALL') return directoryUsers;
    if (roleFilter === 'CLASSROOM') return [];
    if (roleFilter === 'SCHOOL') {
      return directoryUsers.filter(
        (u) => u.role === 'SCHOOL' || u.role === 'ADMIN'
      );
    }
    return directoryUsers.filter((u) => u.role === roleFilter);
  }, [directoryUsers, roleFilter]);

  const directRoomByPeerId = useMemo(() => {
    const map = new Map<string, ChatRoomItem>();
    for (const dr of directRooms) {
      if (dr.peer?.id) {
        map.set(dr.peer.id, dr);
      }
    }
    return map;
  }, [directRooms]);

  const matchesSearch = (text?: string | null) => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (text || '').toLowerCase().includes(q);
  };

  // Lista unificada por Role para exibição direta na lista de chats (sem precisar abrir modal!)
  const filteredClassrooms = useMemo(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'CLASSROOM') return [];
    return classroomRooms.filter((cr) => matchesSearch(cr.name));
  }, [classroomRooms, roleFilter, userSearchQuery]);

  const teacherContacts = useMemo(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'TEACHER') return [];
    const items: Array<{ user: ChatUserOption; room?: ChatRoomItem }> = [];
    const seenIds = new Set<string>();

    for (const dr of directRooms) {
      if (dr.peer?.role === 'TEACHER' && matchesSearch(dr.name)) {
        seenIds.add(dr.peer.id);
        items.push({
          user: {
            id: dr.peer.id,
            name: dr.peer.name,
            email: dr.peer.email || '',
            role: dr.peer.role,
          },
          room: dr,
        });
      }
    }
    for (const u of directoryUsers) {
      if (u.role === 'TEACHER' && !seenIds.has(u.id) && matchesSearch(u.name)) {
        seenIds.add(u.id);
        items.push({ user: u, room: directRoomByPeerId.get(u.id) });
      }
    }
    return items;
  }, [directRooms, directoryUsers, directRoomByPeerId, roleFilter, userSearchQuery]);

  const coordinationContacts = useMemo(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'SCHOOL') return [];
    const items: Array<{ user: ChatUserOption; room?: ChatRoomItem }> = [];
    const seenIds = new Set<string>();

    for (const dr of directRooms) {
      if (
        (dr.peer?.role === 'SCHOOL' || dr.peer?.role === 'ADMIN') &&
        matchesSearch(dr.name)
      ) {
        seenIds.add(dr.peer.id);
        items.push({
          user: {
            id: dr.peer.id,
            name: dr.peer.name,
            email: dr.peer.email || '',
            role: dr.peer.role,
          },
          room: dr,
        });
      }
    }
    for (const u of directoryUsers) {
      if (
        (u.role === 'SCHOOL' || u.role === 'ADMIN') &&
        !seenIds.has(u.id) &&
        matchesSearch(u.name)
      ) {
        seenIds.add(u.id);
        items.push({ user: u, room: directRoomByPeerId.get(u.id) });
      }
    }
    return items;
  }, [directRooms, directoryUsers, directRoomByPeerId, roleFilter, userSearchQuery]);

  const colleagueContacts = useMemo(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'STUDENT') {
      return { added: [], discover: [] };
    }
    const added: Array<{ user: ChatUserOption; room?: ChatRoomItem }> = [];
    const discover: Array<{ user: ChatUserOption; room?: ChatRoomItem }> = [];
    const seenIds = new Set<string>();

    // 1. Colegas que já possuem conversa direta iniciada
    for (const dr of directRooms) {
      if (
        (!dr.peer?.role || dr.peer.role === 'STUDENT') &&
        dr.peer?.id &&
        matchesSearch(dr.name)
      ) {
        seenIds.add(dr.peer.id);
        added.push({
          user: {
            id: dr.peer.id,
            name: dr.peer.name,
            email: dr.peer.email || '',
            role: dr.peer.role || 'STUDENT',
          },
          room: dr,
        });
      }
    }

    // 2. Colegas do diretório (adicionados vs outros estudantes disponíveis para adicionar)
    for (const u of directoryUsers) {
      if (
        (!u.role || u.role === 'STUDENT') &&
        !seenIds.has(u.id) &&
        matchesSearch(u.name)
      ) {
        seenIds.add(u.id);
        const existingRoom = directRoomByPeerId.get(u.id);
        if (addedColleagueIds.includes(u.id) || existingRoom) {
          added.push({ user: u, room: existingRoom });
        } else {
          discover.push({ user: u, room: existingRoom });
        }
      }
    }

    return { added, discover };
  }, [
    directRooms,
    directoryUsers,
    directRoomByPeerId,
    addedColleagueIds,
    roleFilter,
    userSearchQuery,
  ]);

  const privateAndClassroomRooms = useMemo(
    () => [...directRooms, ...classroomRooms],
    [directRooms, classroomRooms]
  );

  const activeRoom = useMemo(() => {
    if (mainTab === 'FORUM') {
      return (
        globalRoom || {
          id: 'global',
          name: 'Comunidade ENEM',
          type: 'GLOBAL' as const,
        }
      );
    }
    return (
      privateAndClassroomRooms.find((r) => r.id === activeRoomId) ||
      privateAndClassroomRooms[0] ||
      null
    );
  }, [mainTab, globalRoom, privateAndClassroomRooms, activeRoomId]);

  const rawMessages = useMemo(() => {
    if (!activeRoom?.id) return [];
    const byId = messagesByRoom[activeRoom.id];
    if (byId && byId.length > 0) return byId;
    if (mainTab === 'FORUM' && messagesByRoom['global']) {
      return messagesByRoom['global'];
    }
    return [];
  }, [activeRoom, messagesByRoom, mainTab]);

  const messages = useMemo(() => {
    if (mainTab === 'FORUM' && forumTopicFilter !== 'ALL') {
      return rawMessages.filter((m) => m.category === forumTopicFilter);
    }
    return rawMessages;
  }, [rawMessages, mainTab, forumTopicFilter]);

  const handleSelectRoom = (room: ChatRoomItem) => {
    setActiveRoomId(room.id);
    setMobileShowRooms(false);
  };

  const handleTextChange = (text: string) => {
    setInputText(text);
    if (socketRef.current && activeRoom?.id) {
      socketRef.current.emit('chat:typing', {
        roomId: activeRoom.id,
        userName: user?.name || 'Usuário',
        isTyping: text.trim().length > 0,
      });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socketRef.current?.emit('chat:typing', {
          roomId: activeRoom.id,
          userName: user?.name || 'Usuário',
          isTyping: false,
        });
      }, 2000);
    }
  };

  const handleSend = async () => {
    const targetRoomId =
      mainTab === 'FORUM' ? activeRoom?.id || 'global' : activeRoom?.id;
    if (!targetRoomId || !inputText.trim() || isSending) return;
    const textToSend = inputText.trim();
    setInputText('');

    // Se o usuário estiver filtrando um tópico diferente no Fórum, sincroniza para exibir a mensagem enviada
    if (
      mainTab === 'FORUM' &&
      forumTopicFilter !== 'ALL' &&
      forumTopicFilter !== selectedCategory
    ) {
      setForumTopicFilter(selectedCategory);
    }

    if (socketRef.current) {
      socketRef.current.emit('chat:typing', {
        roomId: targetRoomId,
        userName: user?.name || 'Usuário',
        isTyping: false,
      });
    }

    await sendMessage({
      roomId: targetRoomId,
      content: textToSend,
      category: selectedCategory,
      subjectTag: subjectTag || undefined,
    });

    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const handleStartDirect = async (
    target: ChatUserOption,
    markAsAddedColleague = true
  ) => {
    if (
      markAsAddedColleague &&
      (!target.role || target.role === 'STUDENT') &&
      !addedColleagueIds.includes(target.id)
    ) {
      handleToggleAddColleague(target.id);
    }
    const existing = directRoomByPeerId.get(target.id);
    if (existing) {
      setMainTab('CHATS');
      setActiveRoomId(existing.id);
      setIsNewDmOpen(false);
      setMobileShowRooms(false);
      return;
    }
    const room = await startDirectChat(target.id);
    if (room) {
      setMainTab('CHATS');
      setIsNewDmOpen(false);
      setMobileShowRooms(false);
    }
  };

  const renderRoomItem = (room: ChatRoomItem) => {
    const isActive = activeRoom?.id === room.id;
    const isClassroom = room.type === 'CLASSROOM';
    const roleInfo = getRoleBadge(room.peer?.role);

    return (
      <TouchableOpacity
        key={room.id}
        style={[styles.roomItem, isActive && styles.roomItemActive]}
        onPress={() => handleSelectRoom(room)}
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.roomIconCircle,
            {
              backgroundColor: isClassroom ? '#DCFCE7' : roleInfo.bg,
            },
          ]}
        >
          <FontAwesome5
            name={isClassroom ? 'graduation-cap' : roleInfo.icon}
            size={14}
            color={isClassroom ? '#16A34A' : roleInfo.color}
          />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              style={[styles.roomName, isActive && styles.roomNameActive]}
              numberOfLines={1}
            >
              {room.name}
            </Text>
            {!isClassroom && room.peer?.role && (
              <View style={[styles.rolePill, { backgroundColor: roleInfo.bg }]}>
                <Text style={[styles.rolePillText, { color: roleInfo.color }]}>
                  {roleInfo.label}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.roomLastMsg} numberOfLines={1}>
            {room.lastMessage
              ? `${room.lastMessage.senderName}: ${room.lastMessage.content}`
              : isClassroom
              ? 'Toque para conversar com a turma'
              : 'Toque para enviar mensagem'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderContactOrRoomRow = (
    item: { user: ChatUserOption; room?: ChatRoomItem },
    isColleagueSection = false,
    isDiscoverColleague = false
  ) => {
    const { user: contact, room } = item;
    const isActive = Boolean(room && activeRoom?.id === room.id);
    const roleInfo = getRoleBadge(contact.role);
    const isAddedColleague =
      addedColleagueIds.includes(contact.id) || Boolean(room);

    return (
      <TouchableOpacity
        key={room ? `room-${room.id}` : `user-${contact.id}`}
        style={[styles.roomItem, isActive && styles.roomItemActive]}
        onPress={() =>
          room ? handleSelectRoom(room) : handleStartDirect(contact, true)
        }
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.roomIconCircle,
            {
              backgroundColor: roleInfo.bg,
            },
          ]}
        >
          <FontAwesome5 name={roleInfo.icon} size={14} color={roleInfo.color} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              style={[styles.roomName, isActive && styles.roomNameActive]}
              numberOfLines={1}
            >
              {contact.name}
            </Text>
            <View style={[styles.rolePill, { backgroundColor: roleInfo.bg }]}>
              <Text style={[styles.rolePillText, { color: roleInfo.color }]}>
                {roleInfo.label}
              </Text>
            </View>
          </View>
          <Text style={styles.roomLastMsg} numberOfLines={1}>
            {room?.lastMessage
              ? `${room.lastMessage.senderName}: ${room.lastMessage.content}`
              : room
              ? 'Conversa aberta • Toque para enviar mensagem'
              : isDiscoverColleague
              ? 'Toque para adicionar como colega e conversar'
              : 'Toque para iniciar conversa direta'}
          </Text>
        </View>

        {isColleagueSection && (
          <TouchableOpacity
            style={[
              styles.colleagueActionPill,
              isAddedColleague
                ? styles.colleagueActionPillAdded
                : styles.colleagueActionPillAdd,
            ]}
            onPress={() => {
              if (!isAddedColleague) {
                handleStartDirect(contact, true);
              } else {
                handleToggleAddColleague(contact.id);
              }
            }}
            activeOpacity={0.8}
          >
            <FontAwesome5
              name={isAddedColleague ? 'user-check' : 'user-plus'}
              size={10}
              color={isAddedColleague ? '#15803D' : '#0284C7'}
            />
            <Text
              style={[
                styles.colleagueActionPillText,
                { color: isAddedColleague ? '#15803D' : '#0284C7' },
              ]}
            >
              {isAddedColleague ? 'Colega' : '+ Colega'}
            </Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  };

  const renderRoleFilteredChatsList = (fullWidthMode = false) => (
    <View
      style={[
        styles.sidebar,
        fullWidthMode
          ? { flex: 1, borderRightWidth: 0 }
          : isWide
          ? styles.sidebarWide
          : styles.sidebarMobile,
      ]}
    >
      <View style={styles.sidebarHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sidebarTitle}>Conversas por Perfil (Role)</Text>
          <Text style={styles.sidebarSubtitle}>
            Selecione uma role e toque direto na pessoa para conversar
          </Text>
        </View>
      </View>

      {/* Abas de filtro direto por Role do outro usuário */}
      <View style={styles.inlineRoleFilterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.inlineRoleFilterScroll}
        >
          {ROLE_FILTER_TABS.map((tab) => {
            const active = roleFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.inlineRoleChip,
                  active && styles.inlineRoleChipActive,
                ]}
                onPress={() => setRoleFilter(tab.key)}
                activeOpacity={0.8}
              >
                <FontAwesome5
                  name={tab.icon}
                  size={11}
                  color={active ? '#FFFFFF' : '#475569'}
                />
                <Text
                  style={[
                    styles.inlineRoleChipText,
                    active && styles.inlineRoleChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Busca rápida integrada diretamente na lista (sem modal) */}
      <View style={styles.inlineSearchBox}>
        <FontAwesome5 name="search" size={12} color="#94A3B8" />
        <TextInput
          style={styles.inlineSearchInput}
          placeholder="Filtrar colega, professor, coordenação ou turma..."
          placeholderTextColor="#94A3B8"
          value={userSearchQuery}
          onChangeText={setUserSearchQuery}
        />
        {userSearchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setUserSearchQuery('')}>
            <FontAwesome5 name="times-circle" size={14} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {/* 1. COLEGAS (ESTUDANTES ADICIONADOS & SUGESTÕES) */}
        {(roleFilter === 'ALL' || roleFilter === 'STUDENT') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              MEUS COLEGAS ({colleagueContacts.added.length})
            </Text>
            {colleagueContacts.added.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Você ainda não adicionou colegas à sua lista rápida. Toque em "+ Colega" em um estudante abaixo para iniciar a conversa!
              </Text>
            ) : (
              colleagueContacts.added.map((item) =>
                renderContactOrRoomRow(item, true, false)
              )
            )}

            {colleagueContacts.discover.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.roomGroupTitle}>
                  ESTUDANTES PARA ADICIONAR COMO COLEGA (
                  {colleagueContacts.discover.length})
                </Text>
                {colleagueContacts.discover.map((item) =>
                  renderContactOrRoomRow(item, true, true)
                )}
              </View>
            )}
          </View>
        )}

        {/* 2. PROFESSORES */}
        {(roleFilter === 'ALL' || roleFilter === 'TEACHER') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              PROFESSORES ({teacherContacts.length})
            </Text>
            {teacherContacts.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Nenhum professor encontrado para o filtro atual.
              </Text>
            ) : (
              teacherContacts.map((item) =>
                renderContactOrRoomRow(item, false, false)
              )
            )}
          </View>
        )}

        {/* 3. COORDENAÇÃO / ESCOLA */}
        {(roleFilter === 'ALL' || roleFilter === 'SCHOOL') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              COORDENAÇÃO & ESCOLA ({coordinationContacts.length})
            </Text>
            {coordinationContacts.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Nenhum contato da coordenação ou escola encontrado.
              </Text>
            ) : (
              coordinationContacts.map((item) =>
                renderContactOrRoomRow(item, false, false)
              )
            )}
          </View>
        )}

        {/* 4. SALAS DAS TURMAS */}
        {(roleFilter === 'ALL' || roleFilter === 'CLASSROOM') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              MINHAS TURMAS ({filteredClassrooms.length})
            </Text>
            {filteredClassrooms.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Entre em uma turma na tela inicial para conversar com sua sala.
              </Text>
            ) : (
              filteredClassrooms.map((cr) => renderRoomItem(cr))
            )}
          </View>
        )}

        {isSearchingUsers && (
          <View style={{ paddingVertical: 14, alignItems: 'center' }}>
            <ActivityIndicator size="small" color="#0284C7" />
          </View>
        )}
      </ScrollView>
    </View>
  );

  const renderSidebar = () => renderRoleFilteredChatsList(false);

  const renderMessage = ({ item }: { item: ChatMessageItem }) => {
    const isMe = item.senderId === user?.id;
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
              onPress={() => toggleLike(item.id)}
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

        {!isWide && mainTab === 'CHATS' && (
          <TouchableOpacity
            style={styles.roomsToggleBtn}
            onPress={() => setMobileShowRooms((prev) => !prev)}
            activeOpacity={0.8}
          >
            <FontAwesome5
              name={mobileShowRooms ? 'comments' : 'users'}
              size={13}
              color="#0284C7"
            />
            <Text style={styles.roomsToggleText}>
              {mobileShowRooms ? 'Ver Chat' : 'Contatos'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.topHeaderTitle} numberOfLines={1}>
            {mainTab === 'FORUM'
              ? 'Fórum de Estudantes ENEM'
              : activeRoom?.name || 'Conversas & Turmas'}
          </Text>
          <Text style={styles.topHeaderSub} numberOfLines={1}>
            {mainTab === 'FORUM'
              ? 'Comunidade opcional • Dúvidas, macetes e debates de questões'
              : activeRoom?.type === 'CLASSROOM'
              ? 'Chat da sua turma com colegas e professor'
              : activeRoom?.peer
              ? `${getRoleBadge(activeRoom.peer.role).label} • ${activeRoom.peer.email}`
              : 'Converse com seus colegas, professores e escola'}
          </Text>
        </View>

        {mainTab === 'FORUM' && hasJoinedForum ? (
          <TouchableOpacity
            style={styles.leaveForumBtn}
            onPress={handleLeaveForum}
            activeOpacity={0.75}
          >
            <FontAwesome5 name="sign-out-alt" size={11} color="#DC2626" />
            <Text style={styles.leaveForumText}>Sair do Fórum</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setIsNewDmOpen(true)}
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
            mainTab === 'CHATS' && styles.modeTabBtnActive,
          ]}
          onPress={() => setMainTab('CHATS')}
          activeOpacity={0.85}
        >
          <FontAwesome5
            name="user-friends"
            size={13}
            color={mainTab === 'CHATS' ? '#0284C7' : '#64748B'}
          />
          <Text
            style={[
              styles.modeTabText,
              mainTab === 'CHATS' && styles.modeTabTextActive,
            ]}
          >
            Colegas, Professores & Escola
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.modeTabBtn,
            mainTab === 'FORUM' && styles.modeTabBtnActiveForum,
          ]}
          onPress={() => setMainTab('FORUM')}
          activeOpacity={0.85}
        >
          <FontAwesome5
            name="comments"
            size={13}
            color={mainTab === 'FORUM' ? '#7C3AED' : '#64748B'}
          />
          <Text
            style={[
              styles.modeTabText,
              mainTab === 'FORUM' && { color: '#7C3AED', fontWeight: '800' },
            ]}
          >
            Fórum de Estudantes
          </Text>
          <View
            style={[
              styles.forumStatusBadge,
              hasJoinedForum
                ? { backgroundColor: '#DCFCE7' }
                : { backgroundColor: '#F1F5F9' },
            ]}
          >
            <Text
              style={[
                styles.forumStatusBadgeText,
                { color: hasJoinedForum ? '#16A34A' : '#64748B' },
              ]}
            >
              {hasJoinedForum ? 'Participando' : 'Opcional'}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* MODO 1: FÓRUM OPCIONAL (QUANDO O USUÁRIO AINDA NÃO ENTROU) */}
      {mainTab === 'FORUM' && !hasJoinedForum ? (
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
              onPress={handleJoinForum}
              activeOpacity={0.85}
            >
              <FontAwesome5 name="door-open" size={14} color="#FFF" />
              <Text style={styles.joinForumBtnText}>
                Quero Participar do Fórum
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.backToPrivateBtn}
              onPress={() => setMainTab('CHATS')}
            >
              <Text style={styles.backToPrivateText}>
                Continuar apenas nos meus chats privados e de turma
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* CORPO DE MENSAGENS (MEUS CHATS OU FÓRUM ATIVO) */
        <View style={styles.mainContainer}>
          {mainTab === 'CHATS' && (isWide || mobileShowRooms) && renderSidebar()}

          {(isWide || !mobileShowRooms || mainTab === 'FORUM') && (
            <KeyboardAvoidingView
              style={styles.chatPane}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={
                Platform.OS === 'ios' ? insets.top + 108 : 24
              }
            >
              {/* Filtro de tópicos do Fórum quando estiver na aba Fórum */}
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
                      onPress={() => setForumTopicFilter('ALL')}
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
                            setForumTopicFilter(c.key);
                            setSelectedCategory(c.key);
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

              {/* Se o usuário está em CHATS mas ainda não selecionou/iniciou nenhuma conversa, exibe a lista por Role diretamente sem modal */}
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
                  renderRoleFilteredChatsList(true)
                )
              ) : isLoadingRooms ||
                (isLoadingMessages && messages.length === 0) ? (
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
                  onContentSizeChange={() =>
                    flatListRef.current?.scrollToEnd({ animated: false })
                  }
                  ListEmptyComponent={
                    <View style={styles.emptyChatBox}>
                      <View style={styles.emptyChatCircle}>
                        <FontAwesome5
                          name="comments"
                          size={28}
                          color="#0284C7"
                        />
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

              {/* COMPOSER DE MENSAGEM */}
              {activeRoom && (
                <View
                  style={[
                    styles.composerContainer,
                    {
                      paddingBottom: isKeyboardVisible
                        ? 10
                        : Math.max(insets.bottom, 12),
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
                          onPress={() => setSelectedCategory(cat.key)}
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
                        onPress={() => setSubjectTag('')}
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
                      onChangeText={handleTextChange}
                      onFocus={() => {
                        setTimeout(() => {
                          flatListRef.current?.scrollToEnd({ animated: true });
                        }, 160);
                      }}
                      multiline
                      maxLength={2000}
                      onSubmitEditing={
                        Platform.OS === 'web' ? handleSend : undefined
                      }
                    />
                    <TouchableOpacity
                      style={[
                        styles.sendBtn,
                        (!inputText.trim() || isSending) && { opacity: 0.5 },
                      ]}
                      onPress={handleSend}
                      disabled={!inputText.trim() || isSending}
                      activeOpacity={0.8}
                    >
                      {isSending ? (
                        <ActivityIndicator size="small" color="#FFF" />
                      ) : (
                        <FontAwesome5
                          name="paper-plane"
                          size={15}
                          color="#FFF"
                        />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </KeyboardAvoidingView>
          )}
        </View>
      )}

      {/* MODAL: INICIAR CONVERSA COM COLEGA, PROFESSOR OU ESCOLA */}
      <Modal
        visible={isNewDmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsNewDmOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Nova Conversa (Colegas, Professores & Escola)
              </Text>
              <TouchableOpacity onPress={() => setIsNewDmOpen(false)}>
                <FontAwesome5 name="times" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Filtro por Papel */}
            <View style={styles.roleFiltersRow}>
              {[
                { key: 'ALL' as RoleFilter, label: 'Todos' },
                { key: 'TEACHER' as RoleFilter, label: 'Professores' },
                { key: 'SCHOOL' as RoleFilter, label: 'Escola' },
                { key: 'STUDENT' as RoleFilter, label: 'Colegas' },
              ].map((rf) => {
                const active = roleFilter === rf.key;
                return (
                  <TouchableOpacity
                    key={rf.key}
                    style={[
                      styles.roleFilterChip,
                      active && styles.roleFilterChipActive,
                    ]}
                    onPress={() => setRoleFilter(rf.key)}
                  >
                    <Text
                      style={[
                        styles.roleFilterText,
                        active && styles.roleFilterTextActive,
                      ]}
                    >
                      {rf.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.modalSearchBox}>
              <FontAwesome5 name="search" size={13} color="#94A3B8" />
              <TextInput
                style={styles.modalSearchInput}
                placeholder="Buscar por nome ou e-mail..."
                placeholderTextColor="#94A3B8"
                value={userSearchQuery}
                onChangeText={setUserSearchQuery}
                autoFocus
              />
            </View>

            {isSearchingUsers ? (
              <ActivityIndicator
                style={{ marginVertical: 24 }}
                color="#0284C7"
              />
            ) : (
              <ScrollView style={{ maxHeight: 340 }}>
                {filteredDirectoryUsers.length === 0 ? (
                  <Text style={styles.emptyUsersText}>
                    Nenhum contato encontrado neste filtro.
                  </Text>
                ) : (
                  filteredDirectoryUsers.map((u) => {
                    const badge = getRoleBadge(u.role);
                    return (
                      <TouchableOpacity
                        key={u.id}
                        style={styles.userRow}
                        onPress={() => handleStartDirect(u)}
                        activeOpacity={0.75}
                      >
                        <View
                          style={[
                            styles.userAvatar,
                            { backgroundColor: badge.bg },
                          ]}
                        >
                          <FontAwesome5
                            name={badge.icon}
                            size={14}
                            color={badge.color}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <Text style={styles.userName}>{u.name}</Text>
                            <View
                              style={[
                                styles.rolePill,
                                { backgroundColor: badge.bg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.rolePillText,
                                  { color: badge.color },
                                ]}
                              >
                                {badge.label}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.userEmail}>{u.email}</Text>
                        </View>
                        <FontAwesome5
                          name="comment-dots"
                          size={15}
                          color="#0284C7"
                        />
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomsToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#E0F2FE',
  },
  roomsToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  topHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  topHeaderSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  leaveForumBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
  },
  leaveForumText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  modeTabsBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modeTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  modeTabBtnActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  modeTabBtnActiveForum: {
    backgroundColor: '#F3E8FF',
    borderColor: '#7C3AED',
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  modeTabTextActive: {
    color: '#0369A1',
    fontWeight: '800',
  },
  forumStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  forumStatusBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  forumOptInContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  forumOptInCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  forumOptInIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  forumOptInTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  forumOptInDesc: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  forumPerksList: {
    width: '100%',
    gap: 10,
    backgroundColor: '#F8FAFC',
    padding: 14,
    borderRadius: 14,
    marginBottom: 20,
  },
  forumPerkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  forumPerkText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  joinForumBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#7C3AED',
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 12,
  },
  joinForumBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  backToPrivateBtn: {
    paddingVertical: 6,
  },
  backToPrivateText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  forumFilterBar: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  forumFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  forumFilterChipActive: {
    backgroundColor: '#7C3AED',
  },
  forumFilterChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  mainContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  sidebarWide: {
    width: 300,
  },
  sidebarMobile: {
    flex: 1,
  },
  sidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sidebarTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  sidebarSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  inlineRoleFilterBar: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingVertical: 8,
  },
  inlineRoleFilterScroll: {
    paddingHorizontal: 12,
    gap: 6,
  },
  inlineRoleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  inlineRoleChipActive: {
    backgroundColor: '#0284C7',
  },
  inlineRoleChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  inlineRoleChipTextActive: {
    color: '#FFFFFF',
  },
  inlineSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  inlineSearchInput: {
    flex: 1,
    fontSize: 12,
    color: '#0F172A',
    paddingVertical: 0,
  },
  colleagueActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  colleagueActionPillAdd: {
    backgroundColor: '#E0F2FE',
    borderColor: '#7DD3FC',
  },
  colleagueActionPillAdded: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  colleagueActionPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  newDmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0284C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  newDmBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  roomGroup: {
    paddingHorizontal: 12,
    paddingTop: 14,
  },
  roomGroupTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.7,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  emptyGroupHint: {
    fontSize: 12,
    color: '#94A3B8',
    paddingHorizontal: 6,
    lineHeight: 17,
  },
  roomItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 4,
  },
  roomItemActive: {
    backgroundColor: '#E0F2FE',
  },
  roomIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  roomNameActive: {
    color: '#0369A1',
  },
  roomLastMsg: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  quickContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
  },
  quickContactAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickContactName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  quickContactRole: {
    fontSize: 10,
    fontWeight: '700',
  },
  chatPane: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#64748B',
  },
  messagesListContent: {
    padding: 16,
    paddingBottom: 20,
    flexGrow: 1,
  },
  emptyChatBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  emptyChatCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyChatTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyChatSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 340,
  },
  startFirstChatBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0284C7',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  startFirstChatText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  msgRow: {
    marginBottom: 12,
    flexDirection: 'row',
  },
  msgRowMe: {
    justifyContent: 'flex-end',
  },
  msgRowOther: {
    justifyContent: 'flex-start',
  },
  msgBubble: {
    maxWidth: '82%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  msgBubbleMe: {
    backgroundColor: '#0284C7',
    borderBottomRightRadius: 4,
  },
  msgBubbleOther: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
  },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  msgSender: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  rolePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rolePillText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  catPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  msgText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#1E293B',
  },
  msgFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 12,
  },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  likeCount: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  msgTime: {
    fontSize: 10,
    color: '#94A3B8',
  },
  typingBar: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    backgroundColor: '#F1F5F9',
  },
  typingText: {
    fontSize: 11,
    fontStyle: 'italic',
    color: '#64748B',
  },
  composerContainer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 12,
  },
  categoryBar: {
    gap: 6,
    paddingBottom: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  catChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  roleFiltersRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  roleFilterChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  roleFilterChipActive: {
    backgroundColor: '#0284C7',
  },
  roleFilterText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  roleFilterTextActive: {
    color: '#FFFFFF',
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 12,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
  },
  emptyUsersText: {
    textAlign: 'center',
    color: '#94A3B8',
    fontSize: 13,
    paddingVertical: 20,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  userEmail: {
    fontSize: 12,
    color: '#64748B',
  },
});
