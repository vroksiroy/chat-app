import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { createSocket } from "../services/socket";

type Message = {
  id: string;
  content?: string;
  imageUrl?: string;
  seen?: boolean;
  createdAt?: string;
  senderId?: string;
  sender?: {
    id: string;
    name?: string;
    email: string;
  };
};

function getSenderId(item: Message): string | undefined {
  return item.sender?.id ?? item.senderId;
}

function getInitials(sender: NonNullable<Message["sender"]>) {
  const source = sender.name || sender.email;
  return source.slice(0, 2).toUpperCase();
}

function formatTime(dateStr?: string) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ChatScreen() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const { token, currentUserId } = useAuth();
  const [socket, setSocket] = useState<any>(null);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [fetching, setFetching] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [someoneTyping, setSomeoneTyping] = useState(false);
  const listRef = useRef<FlatList>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUserIdRef = useRef(currentUserId);
  useEffect(() => { currentUserIdRef.current = currentUserId; }, [currentUserId]);

  useEffect(() => {
    api.get(`/chat/messages/${conversationId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setMessages(res.data))
      .catch(() => {})
      .finally(() => setFetching(false));
  }, [conversationId, token]);

  useEffect(() => {
    if (!token) return;
    const newSocket = createSocket(token);
    setSocket(newSocket);
    newSocket.emit("mark_seen", conversationId);
    newSocket.emit("join_conversation", conversationId);
    newSocket.on("receive_message", (msg: Message) => {
      setMessages((prev) => [...prev, msg]);
      if (getSenderId(msg) === currentUserIdRef.current) {
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
      }
    });
    newSocket.on("messages_seen", () => {
      setMessages((prev) => prev.map((msg) => ({ ...msg, seen: true })));
    });
    newSocket.on("user_typing", () => setSomeoneTyping(true));
    newSocket.on("user_stop_typing", () => setSomeoneTyping(false));
    return () => { newSocket.disconnect(); };
  }, [token, conversationId]);

  const handleTextChange = (value: string) => {
    setText(value);
    if (!socket) return;
    socket.emit("typing", conversationId);
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      socket.emit("stop_typing", conversationId);
    }, 1500);
  };

  const sendMessage = () => {
    if (!text.trim() || !socket) return;
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    socket.emit("stop_typing", conversationId);
    socket.emit("send_message", { conversationId, content: text.trim() });
    setText("");
  };

  const handlePickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (result.canceled || !socket) return;

    const { uri } = result.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", { uri, name: "image.jpg", type: "image/jpeg" } as any);
      const res = await api.post("/upload", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          Authorization: `Bearer ${token}`,
        },
      });
      socket.emit("send_message", { conversationId, imageUrl: res.data.url });
    } catch {
      // silent
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <View style={styles.headerAvatar}>
          <Text style={styles.headerAvatarText}>CH</Text>
        </View>
        <View style={styles.headerInfo}>
          <Text style={styles.headerName}>Chat</Text>
          <Text style={styles.headerSub}>tap here for contact info</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {fetching ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#128C7E" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            style={styles.list}
            onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
            contentContainerStyle={
              messages.length === 0 ? styles.emptyContainer : styles.listContent
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
              </View>
            }
            renderItem={({ item, index }) => {
              const isMine = getSenderId(item) === currentUserId;
              const prevItem = messages[index - 1];
              const showAvatar =
                !isMine && (!prevItem || getSenderId(prevItem) !== getSenderId(item));

              return (
                <View style={[styles.row, isMine ? styles.rowMine : styles.rowTheirs]}>
                  {!isMine && (
                    <View style={styles.avatarCol}>
                      {showAvatar ? (
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>
                            {item.sender ? getInitials(item.sender) : "?"}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.avatarSpacer} />
                      )}
                    </View>
                  )}

                  <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    {item.imageUrl ? (
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={styles.bubbleImage}
                        resizeMode="cover"
                      />
                    ) : null}
                    {item.content ? (
                      <Text style={styles.bubbleText}>{item.content}</Text>
                    ) : null}
                    <View style={styles.metaRow}>
                      <Text style={styles.timestamp}>{formatTime(item.createdAt)}</Text>
                      {isMine && item.seen && <Text style={styles.tick}>✓✓</Text>}
                    </View>
                    <View style={isMine ? styles.tailMine : styles.tailTheirs} />
                  </View>
                </View>
              );
            }}
          />
        )}

        {someoneTyping && (
          <View style={styles.typingRow}>
            <View style={styles.avatarCol}>
              <View style={styles.avatarSpacer} />
            </View>
            <View style={styles.typingBubble}>
              <Text style={styles.typingDots}>• • •</Text>
              <View style={styles.tailTheirs} />
            </View>
          </View>
        )}

        <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable
            style={({ pressed }) => [styles.attachBtn, pressed && { opacity: 0.7 }]}
            onPress={handlePickImage}
            disabled={uploading}
          >
            {uploading ? (
              <ActivityIndicator size="small" color="#667781" />
            ) : (
              <Text style={styles.attachIcon}>📎</Text>
            )}
          </Pressable>

          <TextInput
            style={styles.input}
            value={text}
            onChangeText={handleTextChange}
            placeholder="Message"
            placeholderTextColor="#8696A0"
            multiline
            onSubmitEditing={sendMessage}
            returnKeyType="send"
            submitBehavior="submit"
          />

          <Pressable
            style={({ pressed }) => [
              styles.sendBtn,
              !text.trim() && styles.sendBtnDisabled,
              pressed && { opacity: 0.8 },
            ]}
            onPress={sendMessage}
            disabled={!text.trim()}
          >
            <Text style={styles.sendIcon}>➤</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: "#ECE5DD",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: "#075E54",
    gap: 10,
  },
  backBtn: {
    paddingRight: 4,
  },
  backText: {
    fontSize: 22,
    color: "#FFFFFF",
    lineHeight: 28,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#128C7E",
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatarText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  headerSub: {
    fontSize: 12,
    color: "#FFFFFF",
    opacity: 0.7,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 8,
    paddingVertical: 12,
    gap: 2,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    alignItems: "center",
  },
  emptyText: {
    color: "#667781",
    fontSize: 15,
    backgroundColor: "rgba(255,255,255,0.7)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 2,
  },
  rowMine: {
    justifyContent: "flex-end",
    paddingRight: 8,
  },
  rowTheirs: {
    justifyContent: "flex-start",
    paddingLeft: 4,
  },
  avatarCol: {
    width: 32,
    marginRight: 4,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#075E54",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  avatarSpacer: {
    width: 28,
  },
  bubble: {
    maxWidth: "75%",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 4,
    overflow: "hidden",
  },
  bubbleMine: {
    backgroundColor: "#DCF8C6",
    borderBottomRightRadius: 2,
  },
  bubbleTheirs: {
    backgroundColor: "#FFFFFF",
    borderBottomLeftRadius: 2,
  },
  bubbleImage: {
    width: 200,
    height: 200,
    borderRadius: 6,
    marginBottom: 4,
  },
  bubbleText: {
    fontSize: 15,
    color: "#111B21",
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 3,
    marginTop: 2,
  },
  timestamp: {
    fontSize: 11,
    color: "#667781",
  },
  tick: {
    fontSize: 11,
    color: "#53BDEB",
  },
  tailMine: {
    position: "absolute",
    bottom: 0,
    right: -7,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: "#DCF8C6",
    borderTopColor: "transparent",
  },
  tailTheirs: {
    position: "absolute",
    bottom: 0,
    left: -7,
    width: 0,
    height: 0,
    borderRightWidth: 8,
    borderTopWidth: 8,
    borderRightColor: "#FFFFFF",
    borderTopColor: "transparent",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 8,
    paddingTop: 8,
    backgroundColor: "#F0F2F5",
    gap: 8,
  },
  attachBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  attachIcon: {
    fontSize: 22,
  },
  input: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: "#111B21",
    maxHeight: 120,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#25D366",
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    backgroundColor: "#128C7E",
    opacity: 0.6,
  },
  sendIcon: {
    color: "#FFFFFF",
    fontSize: 18,
    marginLeft: 2,
  },
  typingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingLeft: 4,
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  typingBubble: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    borderBottomLeftRadius: 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typingDots: {
    fontSize: 16,
    color: "#667781",
    letterSpacing: 3,
  },
});
