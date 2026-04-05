import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
} from "react-native";
import { LineChart } from "react-native-gifted-charts";
import Icon from "react-native-vector-icons/Ionicons";
import COLORS from "../../theme/colors";
import { getAnprMonthlyTraffic } from "../../api/anpr.api";

const { width } = Dimensions.get("window");

const MonthlyTrafficChart = ({ lastUpdate, refreshing }) => {
  const [loading, setLoading] = useState(true);
  const [monthlyData, setMonthlyData] = useState([]);

  const fetchMonthlyData = useCallback(async () => {
    try {
      setLoading(true);
      const monthly = await getAnprMonthlyTraffic();
      const monthlyDataContent = monthly?.Data || monthly?.data || monthly || [];
      setMonthlyData(monthlyDataContent);
    } catch (error) {
      console.error("Error fetching Monthly Traffic data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMonthlyData();
  }, [fetchMonthlyData]);

  useEffect(() => {
    if (refreshing) {
      fetchMonthlyData();
    }
  }, [refreshing, fetchMonthlyData]);

  const renderChart = (data) => {
    let hasData = false;
    const counts = data?.Counts || data?.counts || data?.Data || data?.data;
    
    if (Array.isArray(counts) && counts.length > 0) {
      hasData = true;
    } else if (typeof counts === 'string' && counts.length > 0) {
      hasData = true;
    } else if (Array.isArray(data) && data.length > 0) {
      hasData = true;
    }

    if (!hasData && !loading) {
      return (
        <View style={styles.chartArea}>
          <Text style={{ color: COLORS.textSecondary }}>No data available</Text>
        </View>
      );
    }

    // Prepare data for react-native-gifted-charts
    let countsArr = [];
    let monthsArr = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    const possibleCounts = data?.Counts || data?.counts || data?.Data || data?.data;
    const possibleMonths = data?.Months || data?.months;

    if (Array.isArray(possibleCounts)) {
      countsArr = possibleCounts;
    } else if (typeof possibleCounts === 'string') {
      countsArr = possibleCounts.split(',').map(n => parseInt(n, 10) || 0);
    }

    if (Array.isArray(possibleMonths)) {
      monthsArr = possibleMonths;
    } else if (Array.isArray(data)) {
      monthsArr = data.map(it => it.Month || it.month || '');
      countsArr = data.map(it => it.Count || it.count || 0);
    }

    const chartData = monthsArr.map((val, index) => ({
      value: countsArr[index] || 0,
      label: val,
    }));

    return (
      <View style={[styles.chartArea, { backgroundColor: '#58b45c', paddingVertical: 10 }]}>
        {loading ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <LineChart
            data={chartData}
            thickness={2}
            color="#FFFFFF"
            noOfSections={3}
            areaChart
            yAxisThickness={0}
            xAxisThickness={0}
            yAxisTextStyle={{ color: '#FFFFFF', fontSize: 10 }}
            xAxisLabelTextStyle={{ color: '#FFFFFF', fontSize: 10 }}
            hideRules={false}
            rulesColor="rgba(255,255,255,0.1)"
            rulesType="solid"
            startFillColor="rgba(255,255,255,0.2)"
            endFillColor="rgba(255,255,255,0.01)"
            yAxisLabelContainerStyle={{ width: 55 }}
            height={100}
            width={width - 90}
            initialSpacing={10}
            spacing={45}
            dataPointsColor="#FFFFFF"
            dataPointsRadius={3}
            textFontSize={10}
            curved
          />
        )}
      </View>
    );
  };

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>Monthly Traffic Volume</Text>
      <Text style={styles.chartSubtitle}>2026</Text>
      {renderChart(monthlyData)}
      <View style={styles.chartFooter}>
        <Icon name="time-outline" size={14} color={COLORS.textSecondary} />
        <Text style={styles.chartFooterText}> Just Updated {lastUpdate}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  chartCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: COLORS.textPrimary,
    marginBottom: 5,
  },
  chartSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 15,
  },
  chartArea: {
    height: 150,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 15,
  },
  chartFooter: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingTop: 10,
  },
  chartFooterText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
});

export default MonthlyTrafficChart;
