import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

type User = {
  id: string;
  name?: string;
  email: string;
};

function getInitials(user: User) {
  const source = user.name || user.email;
  return source.slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ["#075E54", "#128C7E", "#25D366", "#34B7F1", "#ECE5DD"];

function avatarColor(id: string) {
  const n = id.charCodeAt(0) + id.charCodeAt(id.length - 1);
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const { token } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleSearch = async (text: string) => {
    setQuery(text);
    if (!text.trim()) return setUsers([]);

    setLoading(true);
    try {
      const res = await api.get(`/user/search?q=${text}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUsers(res.data);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  const startChat = async (userId: string) => {
    try {
      const res = await api.post(
        "/chat/conversation",
        { userId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      router.push({ pathname: "/chat", params: { conversationId: res.data.id } } as any);
    } catch {
      // silent
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <View style={styles.searchBox}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search name or email..."
            placeholderTextColor="#8696A0"
            value={query}
            onChangeText={handleSearch}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
          />
          {loading && <ActivityIndicator size="small" color="#25D366" />}
        </View>
      </View>

      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        contentContainerStyle={users.length === 0 ? styles.emptyContainer : undefined}
        ListEmptyComponent={
          query.trim() && !loading ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>{`No contacts found for '${query}'`}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: "#F0F2F5" }]}
            onPress={() => startChat(item.id)}
          >
            <View style={[styles.avatar, { backgroundColor: avatarColor(item.id) }]}>
              <Text style={styles.avatarText}>{getInitials(item)}</Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{item.name || item.email}</Text>
              {item.name ? <Text style={styles.email}>{item.email}</Text> : null}
            </View>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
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
    paddingHorizontal: 4,
  },
  backText: {
    fontSize: 22,
    color: "#FFFFFF",
    lineHeight: 28,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#111B21",
    paddingVertical: 0,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  empty: {
    paddingTop: 60,
    alignItems: "center",
  },
  emptyText: {
    color: "#667781",
    fontSize: 15,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
  },
  separator: {
    height: 1,
    backgroundColor: "#E9EDEF",
    marginLeft: 72,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: "500",
    color: "#111B21",
    marginBottom: 2,
  },
  email: {
    fontSize: 13,
    color: "#667781",
  },
});
