import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Icon from "react-native-vector-icons/Ionicons";
import FontAwesome from "react-native-vector-icons/FontAwesome";
import { useNavigation, DrawerActions } from "@react-navigation/native";
import COLORS from "../../theme/colors";
import { 
  getAnprDashboardOverview, 
} from "../../api/anpr.api";
import HourlyTrafficChart from "../../components/dashboard/HourlyTrafficChart";
import DailyTrafficChart from "../../components/dashboard/DailyTrafficChart";
import MonthlyTrafficChart from "../../components/dashboard/MonthlyTrafficChart";
import AnprTransactionTable from "../../components/dashboard/AnprTransactionTable";
import AnprCameraTable from "../../components/dashboard/AnprCameraTable";

const { width } = Dimensions.get("window");

const AnprDashboardScreen = () => {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      const ov = await getAnprDashboardOverview().catch(e => { 
        console.warn("Overview API failed", e); 
        return null; 
      });
      
      if (ov) {
        const ovData = ov?.Data || ov?.data || ov;
        setOverview(ovData);
      }
    } catch (error) {
      console.error("Error fetching ANPR dashboard data:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchDashboardData();
  }, [fetchDashboardData]);

  const StatCard = ({ title, value, icon, color, lastUpdate, iconType = "ionicons" }) => (
    <View style={styles.statCard}>
      <View style={styles.statCardContent}>
        <View style={[styles.iconContainer, { backgroundColor: color }]}>
          {iconType === "ionicons" ? (
            <Icon name={icon} size={24} color="#fff" />
          ) : (
            <FontAwesome name={icon} size={24} color="#fff" />
          )}
        </View>
        <View style={styles.statInfo}>
          <Text style={styles.statTitle}>{title}</Text>
          <Text style={styles.statValue}>{value || 0}</Text>
        </View>
      </View>
      <Text style={styles.lastUpdateText}>
        <Text style={{ color: "#10B981" }}>{lastUpdate}</Text> last update
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())}
          style={styles.menuButton}
        >
          <Icon name="menu" size={28} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ANPR DASHBOARD</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
        }
      >
        {/* Stats Cards Row 1 */}
        <View style={styles.statsRow}>
          <StatCard
            title="TOTAL ANPR CAMERA"
            value={overview?.TotalAnpr}
            icon="videocam"
            color="#1F2937"
            lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""}
          />
          <StatCard
            title="OFFLINE ANPR"
            value={overview?.TotalOfflineAnpr}
            icon="videocam-off"
            color="#F43F5E"
            lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""}
          />
        </View>

        {/* Stats Cards Row 2 */}
        <View style={styles.statsRow}>
          <StatCard
            title="ONLINE ANPR"
            value={overview?.TotalOnlineAnpr}
            icon="videocam"
            color="#10B981"
            lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""}
          />
          <StatCard
            title="TOTAL TRANSACTION"
            value={overview?.TotalAnprTranx}
            icon="bus"
            color="#3B82F6"
            lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""}
          />
        </View>

        {/* Charts Section */}
        <HourlyTrafficChart 
          lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""} 
          refreshing={refreshing}
        />

        <DailyTrafficChart 
          lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""} 
          refreshing={refreshing}
        />

        <MonthlyTrafficChart 
          lastUpdate={overview?.LastUpdate?.split(' ')[1] || ""} 
          refreshing={refreshing}
        />

        <AnprTransactionTable refreshing={refreshing} />
        <AnprCameraTable refreshing={refreshing} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
  },
  menuButton: {
    padding: 5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: COLORS.textPrimary,
  },
  scrollContent: {
    padding: 15,
    paddingBottom: 60, // Increased bottom padding for the entire dashboard
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 15,
  },
  statCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 15,
    width: (width - 40) / 2,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  statCardContent: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  statInfo: {
    flex: 1,
  },
  statTitle: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: "bold",
  },
  statValue: {
    fontSize: 20,
    fontWeight: "bold",
    color: COLORS.textPrimary,
  },
  lastUpdateText: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
});

export default AnprDashboardScreen;
