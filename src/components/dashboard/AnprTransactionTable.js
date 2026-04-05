import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  TextInput,
} from "react-native";
import Icon from "react-native-vector-icons/Ionicons";
import COLORS from "../../theme/colors";
import { getAnprTransactions } from "../../api/anpr.api";

const { width } = Dimensions.get("window");

const AnprTransactionTable = ({ refreshing }) => {
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [searchText, setSearchText] = useState("");
  const [currentDateTime, setCurrentDateTime] = useState("");

  const fetchTransactions = useCallback(async () => {
    try {
      if (transactions.length === 0) {
        setLoading(true);
      }
      const res = await getAnprTransactions();
      const data = res?.Transactions || res?.transactions || res?.Data || res?.data || [];
      setTransactions(Array.isArray(data) ? data : []);

      // Update the date/time when data is fetched
      const now = new Date();
      const dateStr = now.toLocaleDateString();
      const timeStr = now.toLocaleTimeString();
      setCurrentDateTime(`${dateStr} ${timeStr}`);
    } catch (error) {
      console.error("Error fetching ANPR transactions:", error);
    } finally {
      setLoading(false);
    }
  }, [transactions.length]);

  const filteredTransactions = transactions.filter((item) => {
    const searchLower = searchText.toLowerCase();
    return (
      item.TransactionId?.toLowerCase().includes(searchLower) ||
      item.LpNumber?.toLowerCase().includes(searchLower) ||
      item.AnprCameraName?.toLowerCase().includes(searchLower) ||
      item.Direction?.toLowerCase().includes(searchLower)
    );
  });

  useEffect(() => {
    fetchTransactions();
  }, []); // Only fetch once on mount

  useEffect(() => {
    if (refreshing) {
      fetchTransactions();
    }
  }, [refreshing]); // Fetch when refreshing becomes true

  const renderHeader = () => (
    <View style={styles.tableHeader}>
      <Text style={[styles.headerText, { width: 50 }]}>SR.NO.</Text>
      <Text style={[styles.headerText, { width: 180 }]}>REFERENCE ID</Text>
      <Text style={[styles.headerText, { width: 150 }]}>ANPR CAMERA</Text>
      <Text style={[styles.headerText, { width: 120 }]}>DIRECTION</Text>
      <Text style={[styles.headerText, { width: 80 }]}>LANE</Text>
      <Text style={[styles.headerText, { width: 100 }]}>LP NUMBER</Text>
      <Text style={[styles.headerText, { width: 160 }]}>CREATION DATETIME</Text>
    </View>
  );

  const renderRow = (item, index) => (
    <View key={item.ID || index} style={[styles.tableRow, index % 2 === 1 && styles.alternateRow]}>
      <Text style={[styles.rowText, { width: 50 }]}>{index + 1}</Text>
      <Text style={[styles.rowText, { width: 180 }]} numberOfLines={1}>{item.TransactionId}</Text>
      <Text style={[styles.rowText, { width: 150 }]}>{item.AnprCameraName}</Text>
      <Text style={[styles.rowText, { width: 120 }]}>{item.Direction}</Text>
      <Text style={[styles.rowText, { width: 80 }]}>{item.Lane}</Text>
      <Text style={[styles.rowText, { width: 100, fontWeight: 'bold' }]}>{item.LpNumber}</Text>
      <Text style={[styles.rowText, { width: 160 }]}>{item.CaptureDateTime}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerBanner}>
        <Text style={styles.headerBannerText}>
          ANPR TRANSACTION STATUS IN TABULER FORM <Text style={styles.dateTimeText}>{currentDateTime}</Text>
        </Text>
      </View>

      <View style={styles.searchContainer}>
        <Icon name="search-outline" size={18} color={COLORS.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search Reference, LP, Camera..."
          value={searchText}
          onChangeText={setSearchText}
          placeholderTextColor="#999"
        />
        {searchText.length > 0 && (
          <TouchableOpacity onPress={() => setSearchText("")}>
            <Icon name="close-circle" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={fetchTransactions} style={{ marginLeft: 10 }}>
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
              {filteredTransactions.length > 0 ? (
                filteredTransactions.map((item, index) => renderRow(item, index))
              ) : (
                <View style={styles.noDataContainer}>
                  <Text style={styles.noDataText}>
                    {searchText ? "No matches found" : "No transactions found"}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </ScrollView>
      
      {!loading && filteredTransactions.length > 0 && (
        <Text style={styles.footerText}>
          Showing 1 to {filteredTransactions.length} of {transactions.length} entries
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
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    paddingTop: 0,
    paddingBottom: 20, // Added padding at bottom for footer visibility
  },
  headerBanner: {
    backgroundColor: '#474d5c',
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
    marginHorizontal: 15,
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
    paddingVertical: 12,
    borderBottomWidth: 1,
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
    paddingVertical: 10,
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
  lpImage: {
    width: 100,
    height: 30,
    backgroundColor: '#eee',
    borderRadius: 4,
  },
  noImageText: {
    fontSize: 10,
    color: '#999',
    fontStyle: 'italic',
  },
  detailButton: {
    backgroundColor: '#20c997',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  detailButtonText: {
    color: '#fff',
    fontSize: 11,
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

export default AnprTransactionTable;
