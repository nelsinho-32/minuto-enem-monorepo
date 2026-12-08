import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Platform } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { safeAsyncStorage as AsyncStorage } from '@/services/safeStorage';
import { BASE_URL } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import { useChatStore } from '@/store/useChatStore';
import {
  ADDED_COLLEAGUES_KEY,
  FORUM_OPT_IN_KEY,
  type ChatCategory,
  type ChatMainTab,
  type ChatMessageItem,
  type ChatRoomItem,
  type ChatRouteParams,
  type ChatUserOption,
  type ColleagueContactsGroup,
  type ContactWithRoom,
  type RoleFilter,
} from './chat.types';

export function useChatController(params: ChatRouteParams) {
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

  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [mainTab, setMainTab] = useState<ChatMainTab>(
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

  const [isNewDmOpen, setIsNewDmOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [directoryUsers, setDirectoryUsers] = useState<ChatUserOption[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [addedColleagueIds, setAddedColleagueIds] = useState<string[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const flatListRef = useRef<FlatList<ChatMessageItem>>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  useEffect(() => {
    AsyncStorage.getItem(FORUM_OPT_IN_KEY)
      .then((val) => {
        if (val === 'true') setHasJoinedForum(true);
      })
      .catch(() => {});

    AsyncStorage.getItem(ADDED_COLLEAGUES_KEY)
      .then((raw) => {
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setAddedColleagueIds(
              parsed.filter((item): item is string => typeof item === 'string')
            );
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleAddColleague = useCallback((targetUserId: string) => {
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
  }, []);

  const handleJoinForum = useCallback(async () => {
    setHasJoinedForum(true);
    try {
      await AsyncStorage.setItem(FORUM_OPT_IN_KEY, 'true');
    } catch {
      // Ignora erro de persistência local
    }
    await fetchRooms();
    setActiveRoomId(globalRoom?.id || 'global');
  }, [fetchRooms, globalRoom?.id, setActiveRoomId]);

  const handleLeaveForum = useCallback(async () => {
    setHasJoinedForum(false);
    try {
      await AsyncStorage.setItem(FORUM_OPT_IN_KEY, 'false');
    } catch {
      // Ignora erro de persistência local
    }
    const firstPrivate = directRooms[0] || classroomRooms[0];
    if (firstPrivate) {
      setActiveRoomId(firstPrivate.id);
    }
    setMainTab('CHATS');
  }, [classroomRooms, directRooms, setActiveRoomId]);

  useEffect(() => {
    if (user?.id) {
      fetchRooms();
      searchUsers('').then((list) => setDirectoryUsers(list));
    }
  }, [user?.id, fetchRooms, searchUsers]);

  useEffect(() => {
    if (params.topic && !inputText) {
      setInputText(`Olá! Estou estudando "${params.topic}" e tenho uma dúvida: `);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.topic]);

  useEffect(() => {
    if (mainTab === 'FORUM') {
      if (hasJoinedForum && globalRoom?.id && activeRoomId !== globalRoom.id) {
        setActiveRoomId(globalRoom.id);
      }
    } else if (activeRoomId === globalRoom?.id) {
      const nextRoom = directRooms[0] || classroomRooms[0];
      if (nextRoom) setActiveRoomId(nextRoom.id);
    }
  }, [
    mainTab,
    hasJoinedForum,
    globalRoom?.id,
    activeRoomId,
    directRooms,
    classroomRooms,
    setActiveRoomId,
  ]);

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

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !activeRoomId) return;

    setTypingUser(null);
    socket.emit('chat:join_room', { roomId: activeRoomId });

    return () => {
      socket.emit('chat:leave_room', { roomId: activeRoomId });
    };
  }, [activeRoomId]);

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

  const matchesSearch = useCallback(
    (text?: string | null) => {
      const q = userSearchQuery.trim().toLowerCase();
      if (!q) return true;
      return (text || '').toLowerCase().includes(q);
    },
    [userSearchQuery]
  );

  const filteredClassrooms = useMemo(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'CLASSROOM') return [];
    return classroomRooms.filter((cr) => matchesSearch(cr.name));
  }, [classroomRooms, roleFilter, matchesSearch]);

  const teacherContacts = useMemo<ContactWithRoom[]>(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'TEACHER') return [];
    const items: ContactWithRoom[] = [];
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
  }, [directRooms, directoryUsers, directRoomByPeerId, roleFilter, matchesSearch]);

  const coordinationContacts = useMemo<ContactWithRoom[]>(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'SCHOOL') return [];
    const items: ContactWithRoom[] = [];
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
  }, [directRooms, directoryUsers, directRoomByPeerId, roleFilter, matchesSearch]);

  const colleagueContacts = useMemo<ColleagueContactsGroup>(() => {
    if (roleFilter !== 'ALL' && roleFilter !== 'STUDENT') {
      return { added: [], discover: [] };
    }
    const added: ContactWithRoom[] = [];
    const discover: ContactWithRoom[] = [];
    const seenIds = new Set<string>();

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
    matchesSearch,
  ]);

  const privateAndClassroomRooms = useMemo(
    () => [...directRooms, ...classroomRooms],
    [directRooms, classroomRooms]
  );

  const activeRoom = useMemo<ChatRoomItem | null>(() => {
    if (mainTab === 'FORUM') {
      return (
        globalRoom || {
          id: 'global',
          name: 'Comunidade ENEM',
          type: 'GLOBAL',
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

  const handleSelectRoom = useCallback(
    (room: ChatRoomItem) => {
      setActiveRoomId(room.id);
      setMobileShowRooms(false);
    },
    [setActiveRoomId]
  );

  const handleTextChange = useCallback(
    (text: string) => {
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
    },
    [activeRoom?.id, user?.name]
  );

  const handleSend = useCallback(async () => {
    const targetRoomId =
      mainTab === 'FORUM' ? activeRoom?.id || 'global' : activeRoom?.id;
    if (!targetRoomId || !inputText.trim() || isSending) return;
    const textToSend = inputText.trim();
    setInputText('');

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
  }, [
    mainTab,
    activeRoom?.id,
    inputText,
    isSending,
    forumTopicFilter,
    selectedCategory,
    user?.name,
    sendMessage,
    subjectTag,
  ]);

  const handleStartDirect = useCallback(
    async (target: ChatUserOption, markAsAddedColleague = true) => {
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
    },
    [
      addedColleagueIds,
      directRoomByPeerId,
      handleToggleAddColleague,
      setActiveRoomId,
      startDirectChat,
    ]
  );

  const scrollToBottom = useCallback((animated = true) => {
    flatListRef.current?.scrollToEnd({ animated });
  }, []);

  return {
    user,
    isKeyboardVisible,
    mainTab,
    setMainTab,
    hasJoinedForum,
    forumTopicFilter,
    setForumTopicFilter,
    inputText,
    selectedCategory,
    setSelectedCategory,
    subjectTag,
    setSubjectTag,
    mobileShowRooms,
    setMobileShowRooms,
    typingUser,
    isNewDmOpen,
    setIsNewDmOpen,
    userSearchQuery,
    setUserSearchQuery,
    roleFilter,
    setRoleFilter,
    isSearchingUsers,
    addedColleagueIds,
    filteredDirectoryUsers,
    filteredClassrooms,
    teacherContacts,
    coordinationContacts,
    colleagueContacts,
    activeRoom,
    messages,
    isLoadingRooms,
    isLoadingMessages,
    isSending,
    flatListRef,
    scrollToBottom,
    toggleLike,
    handleToggleAddColleague,
    handleJoinForum,
    handleLeaveForum,
    handleSelectRoom,
    handleTextChange,
    handleSend,
    handleStartDirect,
  };
}
