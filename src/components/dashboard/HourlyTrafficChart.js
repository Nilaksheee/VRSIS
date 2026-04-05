import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
} from "react-native";
import { BarChart } from "react-native-gifted-charts";
import Icon from "react-native-vector-icons/Ionicons";
import COLORS from "../../theme/colors";
import { getAnprHourlyTraffic } from "../../api/anpr.api";

const { width } = Dimensions.get("window");

// Module-level cache for instant data on re-mount
let cachedHourlyData = null;
let cachedMaxValue = 3000;

const HourlyTrafficChart = ({ lastUpdate, refreshing }) => {
  const [loading, setLoading] = useState(!cachedHourlyData);
  const [hourlyData, setHourlyData] = useState(cachedHourlyData || { Counts: [] });
  const [maxValue, setMaxValue] = useState(cachedMaxValue);

  const fetchHourlyData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const hourly = await getAnprHourlyTraffic();
      const hourlyDataContent = hourly?.Data || hourly?.data || hourly || { Counts: [] };
      
      setHourlyData(hourlyDataContent);
      cachedHourlyData = hourlyDataContent;

      // Calculate dynamic max value
      let countsArr = [];
      const counts = hourlyDataContent?.Counts || hourlyDataContent?.counts || hourlyDataContent?.Data || hourlyDataContent?.data;
      if (Array.isArray(counts)) {
        countsArr = counts;
      } else if (typeof counts === 'string') {
        countsArr = counts.split(',').map(n => parseInt(n, 10) || 0);
      }
      const max = Math.max(...countsArr, 10); // Minimum 10 to avoid 0 scale
      const newMaxValue = Math.ceil(max * 1.1); // Only 10% padding so max bar is the tallest
      setMaxValue(newMaxValue);
      cachedMaxValue = newMaxValue;
    } catch (error) {
      console.error("Error fetching Hourly Traffic data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHourlyData(!cachedHourlyData);
  }, [fetchHourlyData]);

  useEffect(() => {
    if (refreshing) {
      fetchHourlyData(false);
    }
  }, [refreshing, fetchHourlyData]);

  const renderChart = (data) => {
    let hasData = false;
    const counts = data?.Counts || data?.counts || data?.Data || data?.data;
    
    if (Array.isArray(counts) && counts.length > 0) {
      hasData = true;
    } else if (typeof counts === 'string' && counts.length > 0) {
      hasData = true;
    } else if (data?.Counts || data?.counts) {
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
    if (Array.isArray(counts)) {
      countsArr = counts;
    } else if (typeof counts === 'string') {
      countsArr = counts.split(',').map(n => parseInt(n, 10) || 0);
    }

    // Ensure we have exactly 24 data points, showing 0 for missing ones
    const chartData = Array.from({ length: 24 }, (_, i) => ({
      value: countsArr[i] || 0,
      label: i.toString(),
      frontColor: '#D1C4E9',
    }));

    return (
      <View style={[styles.chartArea, { backgroundColor: '#474d5c', paddingVertical: 15 }]}>
        {loading && !hourlyData.Counts?.length ? 
          <ActivityIndicator size="small" color={COLORS.primary} />
         : (
          <BarChart
            data={chartData}
            barWidth={24}
            noOfSections={4}
            maxValue={maxValue}
            yAxisThickness={0}
            xAxisThickness={0}
            yAxisTextStyle={{ color: '#FFFFFF', fontSize: 10 }}
            xAxisLabelTextStyle={{ color: '#FFFFFF', fontSize: 10 }}
            hideRules={false}
            rulesColor="rgba(255,255,255,0.1)"
            rulesType="solid"
            yAxisLabelContainerStyle={{ width: 45 }}
            height={130}
            width={width - 70}
            initialSpacing={15}
            spacing={18}
            borderRadius={4}
            isAnimated
            scrollAnimation
            animationDuration={600}
            // Pointer configuration for instant tooltip on tap/hover
            pointerConfig={{
              pointerStripColor: 'rgba(255,255,255,0.3)',
              pointerStripWidth: 2,
              pointerColor: '#D1C4E9',
              radius: 6,
              pointerLabelWidth: 100,
              pointerLabelHeight: 50,
              activatePointersOnLongPress: false,
              autoActivate: true,
              pointerLabelComponent: items => {
                return (
                  <View
                    style={{
                      height: 50,
                      width: 100,
                      backgroundColor: 'rgba(28, 28, 28, 0.95)',
                      borderRadius: 8,
                      justifyContent: 'center',
                      paddingLeft: 10,
                      marginLeft: 15, // Shift to the right of the bar
                      marginTop: 25, // Centered vertically beside the bar
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.3)',
                      elevation: 6,
                    }}>
                    <Text style={{color: 'white', fontWeight: 'bold', fontSize: 12}}>{items[0].label}:00</Text>
                    <View style={{flexDirection: 'row', alignItems: 'center', marginTop: 2}}>
                        <View style={{height: 8, width: 8, backgroundColor: '#D1C4E9', marginRight: 4, borderRadius: 2}} />
                        <Text style={{color: 'white', fontSize: 11}}>Traffic: {items[0].value.toLocaleString()}</Text>
                    </View>
                  </View>
                );
              },
            }}
          />
        )}
      </View>
    );
  };

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>Today Hourly Traffic Volume</Text>
      <Text style={styles.chartSubtitle}>Hourly Traffic</Text>
      {renderChart(hourlyData)}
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

export default HourlyTrafficChart;
