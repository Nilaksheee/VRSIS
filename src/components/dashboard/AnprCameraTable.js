import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  TextInput,
} from "react-native";
import Icon from "react-native-vector-icons/Ionicons";
import COLORS from "../../theme/colors";
import { getAnprCameras } from "../../api/anpr.api";

const { width } = Dimensions.get("window");

const AnprCameraTable = ({ refreshing }) => {
  const [loading, setLoading] = useState(true);
  const [cameras, setCameras] = useState([]);
  const [searchText, setSearchText] = useState("");
  const [currentDateTime, setCurrentDateTime] = useState("");

  const fetchCameras = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getAnprCameras();
      const data = res?.Cameras || res?.cameras || res?.Data || res?.data || [];
      setCameras(Array.isArray(data) ? data : []);
      
      // Update the date/time when data is fetched
      const now = new Date();
      const dateStr = now.toLocaleDateString();
      const timeStr = now.toLocaleTimeString();
      setCurrentDateTime(`${dateStr} ${timeStr}`);
    } catch (error) {
      console.error("Error fetching ANPR cameras:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const filteredCameras = cameras.filter((item) => {
    const searchLower = searchText.toLowerCase();
    return (
      item.AnprCode?.toLowerCase().includes(searchLower) ||
      item.AnprName?.toLowerCase().includes(searchLower) ||
      item.Description?.toLowerCase().includes(searchLower) ||
      item.Direction?.toLowerCase().includes(searchLower) ||
      item.Lane?.toLowerCase().includes(searchLower) ||
      item.StatusText?.toLowerCase().includes(searchLower)
    );
  });

  useEffect(() => {
    fetchCameras();
  }, [fetchCameras]);

  useEffect(() => {
    if (refreshing) {
      fetchCameras();
    }
  }, [refreshing, fetchCameras]);

  const renderHeader = () => (
    <View style={styles.tableHeader}>
      <Text style={[styles.headerText, { width: 50 }]}>SR.NO.</Text>
      <Text style={[styles.headerText, { width: 150 }]}>ANPR CAMERA</Text>
      <Text style={[styles.headerText, { width: 200 }]}>DESCRIPTION</Text>
      <Text style={[styles.headerText, { width: 120 }]}>DIRECTION</Text>
      <Text style={[styles.headerText, { width: 80 }]}>LANE</Text>
      <Text style={[styles.headerText, { width: 100 }]}>STATUS</Text>
    </View>
  );

  const renderRow = (item, index) => (
    <View key={item.ID || index} style={[styles.tableRow, index % 2 === 1 && styles.alternateRow]}>
      <Text style={[styles.rowText, { width: 50 }]}>{index + 1}</Text>
      <Text style={[styles.rowText, { width: 150 }]} numberOfLines={1}>{item.AnprName}</Text>
      <Text style={[styles.rowText, { width: 200 }]} numberOfLines={1}>{item.Description}</Text>
      <Text style={[styles.rowText, { width: 120 }]}>{item.Direction}</Text>
      <Text style={[styles.rowText, { width: 80 }]}>{item.Lane}</Text>
      <View style={[styles.rowText, { width: 100 }]}>
        <View style={[styles.statusBadge, item.StatusText === "Online" ? styles.statusOnline : styles.statusOffline]}>
          <Text style={styles.statusText}>{item.StatusText}</Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerBanner}>
        <Text style={styles.headerBannerText}>
          ANPR CAMERA STATUS IN TABULER FORM <Text style={styles.dateTimeText}>{currentDateTime}</Text>
        </Text>
      </View>

      <View style={styles.searchContainer}>
        <Icon name="search-outline" size={18} color={COLORS.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search Camera, Description, Status..."
          value={searchText}
          onChangeText={setSearchText}
          placeholderTextColor="#999"
        />
        {searchText.length > 0 && (
          <TouchableOpacity onPress={() => setSearchText("")}>
            <Icon name="close-circle" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={fetchCameras} style={{ marginLeft: 10 }}>
          <Icon name="refresh-outline" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={true} 
        style={{ marginBottom: 5 }}
        contentContainerStyle={{ paddingBottom: 25 }} // More padding for horizontal scrollbar visibility
      >
        <View>
          {renderHeader()}
          {loading ? (
            <View style={styles.loaderContainer}>
              <ActivityIndicator size="large" color={COLORS.primary} />
            </View>
          ) : (
            <ScrollView 
              style={{ maxHeight: 400 }} 
              showsVerticalScrollIndicator={true}
              contentContainerStyle={{ paddingBottom: 20 }} // Add padding inside the vertical list
            >
              {filteredCameras.length > 0 ? (
                filteredCameras.map((item, index) => renderRow(item, index))
              ) : (
                <View style={styles.noDataContainer}>
                  <Text style={styles.noDataText}>
                    {searchText ? "No matches found" : "No cameras found"}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </ScrollView>
      
      {!loading && filteredCameras.length > 0 && (
        <Text style={styles.footerText}>
          Showing 1 to {filteredCameras.length} of {cameras.length} entries
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    elevation: 3,
    paddingTop: 0, // Header banner will be at the very top
    paddingBottom: 20, // Added padding at bottom for footer visibility
  },
  headerBanner: {
    backgroundColor: '#474d5c', // Dark blue/grey background
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    marginBottom: 15,
  },
  headerBannerText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  dateTimeText: {
    fontSize: 12,
    fontWeight: 'normal',
    color: '#ddd',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: COLORS.textPrimary,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 15,
    marginHorizontal: 15, // Added horizontal margin to align with banner
    height: 40,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    paddingVertical: 0,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    paddingVertical: 5,
    borderBottomWidth: 12,
    borderBottomColor: '#334155',
  },
  headerText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    paddingHorizontal: 10,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  alternateRow: {
    backgroundColor: '#161E2E',
  },
  rowText: {
    fontSize: 12,
    color: COLORS.textPrimary,
    paddingHorizontal: 10,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2, // Added small margin
  },
  statusOnline: {
    backgroundColor: '#10B981', // Green
  },
  statusOffline: {
    backgroundColor: '#EF4444', // Red
  },
  statusText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  loaderContainer: {
    padding: 40,
    alignItems: 'center',
    width: width - 60,
  },
  noDataContainer: {
    padding: 40,
    alignItems: 'center',
    width: width - 60,
  },
  noDataText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  footerText: {
    marginTop: 10,
    marginHorizontal: 15,
    fontSize: 12,
    color: COLORS.textPrimary, // Changed from textSecondary to textPrimary for better visibility
    fontStyle: 'italic',
    paddingBottom: 5, // Extra space at the bottom
  },
});

export default AnprCameraTable;