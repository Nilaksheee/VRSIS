import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, Image, Modal, ScrollView, useWindowDimensions, Alert } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import COLORS from '../../theme/colors';
import { getCameraDataApi, getCameraInfoForIncidentApi, getEventTypesApi, saveIncidentApi } from '../../api/home.api';

const IncidentFromScreenshotScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const params = route?.params || {};

  const capturedUri = (params?.capturedUri ?? '').toString();
  const code = (params?.code ?? '').toString();
  const name = (params?.name ?? '').toString();

  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth < 820;

  const [eventTypes, setEventTypes] = useState([]);
  const [eventPickerVisible, setEventPickerVisible] = useState(false);
  const [selectedEventType, setSelectedEventType] = useState(null);
  const [cameraInfo, setCameraInfo] = useState(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [resolvedCameraId, setResolvedCameraId] = useState(null);
  const [saving, setSaving] = useState(false);

  const cameraIdParam = useMemo(() => {
    const v = params?.cameraId ?? params?.cameraID ?? params?.id ?? params?.camera_id;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [params?.cameraId, params?.cameraID, params?.camera_id, params?.id]);

  const normalizeEventTypes = useCallback((payload) => {
    let p = payload;
    if (typeof p === 'string') {
      try {
        p = JSON.parse(p);
      } catch {
        p = [];
      }
    }
    if (p && !Array.isArray(p) && Array.isArray(p?.Data)) p = p.Data;
    const items = Array.isArray(p) ? p : [];
    const mapped = items
      .map((it) => {
        const id = it?.EventId ?? it?.ID ?? it?.Id ?? it?.id;
        const label = (it?.EventShortName ?? it?.EventLongName ?? it?.Name ?? '').toString().trim();
        if (!id || !label) return null;
        return { id, label, raw: it };
      })
      .filter(Boolean);
    return mapped;
  }, []);

  const loadIncidentMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      let camId = cameraIdParam;
      if (!camId && resolvedCameraId) camId = resolvedCameraId;

      if (!camId && code) {
        try {
          const camRes = await getCameraDataApi();
          const cams = camRes?.Data ?? camRes?.data ?? camRes;
          const arr = Array.isArray(cams) ? cams : [];
          const hit = arr.find((c) => (c?.VidsCameraCode ?? c?.Code ?? c?.code ?? '').toString() === code);
          const derived = Number(hit?.ID ?? hit?.Id ?? hit?.id);
          if (Number.isFinite(derived) && derived > 0) {
            camId = derived;
            setResolvedCameraId(derived);
          }
        } catch {
        }
      }

      const [evtRes, camInfoRes] = await Promise.all([
        getEventTypesApi().catch(() => null),
        camId ? getCameraInfoForIncidentApi(camId).catch(() => null) : Promise.resolve(null),
      ]);

      const evtPayload = evtRes?.Data ?? evtRes?.data ?? evtRes;
      setEventTypes(normalizeEventTypes(evtPayload));

      const camInfoPayload = camInfoRes?.Data ?? camInfoRes?.data ?? camInfoRes;
      setCameraInfo(camInfoPayload && typeof camInfoPayload === 'object' ? camInfoPayload : null);
    } finally {
      setMetaLoading(false);
    }
  }, [cameraIdParam, code, normalizeEventTypes, resolvedCameraId]);

  useEffect(() => {
    if (!capturedUri) {
      Alert.alert('Screenshot', 'No screenshot available.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
      return;
    }
    loadIncidentMeta();
  }, [capturedUri, loadIncidentMeta, navigation]);

  const cameraLabel = useMemo(() => {
    const t = code || name || '-';
    return `Camera: ${t}`;
  }, [code, name]);

  const handleGenerate = useCallback(async () => {
    if (!selectedEventType?.id) return;
    const camIdRaw =
      cameraInfo?.ID ??
      resolvedCameraId ??
      cameraIdParam;
    const camId = Number(camIdRaw);
    if (!Number.isFinite(camId) || camId <= 0) {
      Alert.alert('Generate Incident', 'Camera ID not available.');
      return;
    }

    setSaving(true);
    try {
      const res = await saveIncidentApi({ cameraId: camId, eventTypeId: selectedEventType.id });
      const msg =
        res?.Message ??
        res?.message ??
        res?.Data?.Message ??
        res?.Data?.message ??
        'Incident saved successfully';
      Alert.alert('Generate Incident', String(msg), [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) {
      Alert.alert('Generate Incident', (e?.message ?? 'Failed to save incident').toString());
    } finally {
      setSaving(false);
    }
  }, [cameraIdParam, cameraInfo?.ID, navigation, resolvedCameraId, selectedEventType?.id]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} numberOfLines={1}>Generate Incident from Screenshot</Text>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerClose}>
            <Icon name="close" size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>

        <View style={styles.body}>
          <View style={[styles.incidentBody, isNarrow && styles.incidentBodyNarrow]}>
            <View style={[styles.incidentLeft, isNarrow && styles.incidentLeftNarrow]}>
              <View style={styles.screenshotCard}>
                {capturedUri ? <Image source={{ uri: capturedUri }} style={styles.screenshotImg} resizeMode="cover" /> : null}
              </View>
              <Text style={styles.screenshotHint} numberOfLines={1}>{cameraLabel}</Text>
            </View>

            <ScrollView style={[styles.incidentRight, isNarrow && styles.incidentRightNarrow]} contentContainerStyle={styles.incidentRightContent}>
              <Text style={styles.sectionLabel}>Event Type <Text style={styles.req}>*</Text></Text>
              <TouchableOpacity style={styles.dropdown} onPress={() => setEventPickerVisible(true)} activeOpacity={0.9}>
                <Text style={styles.dropdownText} numberOfLines={1}>
                  {selectedEventType?.label || 'Select Event Type'}
                </Text>
                <Icon name="chevron-down" size={18} color="#111827" />
              </TouchableOpacity>

              <Text style={styles.sectionTitle}>Camera Information</Text>
              {metaLoading ? (
                <View style={styles.infoCard}>
                  <Text style={styles.metaMuted}>Loading...</Text>
                </View>
              ) : cameraInfo ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoRow}>Camera ID: {cameraInfo?.ID ?? '-'}</Text>
                  <Text style={styles.infoRow}>Client ID: {cameraInfo?.ClientId ?? '-'}</Text>
                  <Text style={styles.infoRow}>Branch ID: {cameraInfo?.BranchId ?? '-'}</Text>
                  <Text style={styles.infoRow}>Direction ID: {cameraInfo?.DirectionId ?? '-'}</Text>
                  <Text style={styles.infoRow}>Lane ID: {cameraInfo?.LaneId ?? '-'}</Text>
                  <Text style={styles.infoRow}>GeoCode: {String(cameraInfo?.GeoCode ?? '-').trim()}</Text>
                </View>
              ) : (
                <View style={styles.infoCard}>
                  <Text style={styles.metaMuted}>Camera info not available</Text>
                </View>
              )}

              <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>Incident Summary</Text>
              <View style={styles.infoCard}>
                <Text style={styles.infoRow}>Detection Type: Manual</Text>
                <Text style={styles.infoRow}>LP Number: Manual</Text>
                <Text style={styles.infoRow}>Vehicle Type: Manual</Text>
                <Text style={styles.infoRow}>Vehicle Class: 1</Text>
                <Text style={styles.infoRow}>Vehicle Speed: 0 km/h</Text>
                <Text style={styles.infoRow}>Manual Edited: Yes</Text>
              </View>
            </ScrollView>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionBtn, styles.actionBtnSecondary]} onPress={() => navigation.goBack()}>
            <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnPrimary, !selectedEventType && styles.actionBtnDisabled]}
            disabled={!selectedEventType || saving}
            onPress={handleGenerate}
          >
            <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>{saving ? 'Generating...' : 'Generate Incident'}</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={eventPickerVisible} transparent animationType="fade" onRequestClose={() => setEventPickerVisible(false)}>
          <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setEventPickerVisible(false)}>
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Select Event Type</Text>
                <TouchableOpacity onPress={() => setEventPickerVisible(false)} style={styles.pickerClose}>
                  <Icon name="close" size={18} color="#111827" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.pickerList} contentContainerStyle={styles.pickerListContent}>
                {eventTypes.length ? (
                  eventTypes.map((it) => {
                    const active = selectedEventType?.id === it.id;
                    return (
                      <TouchableOpacity
                        key={String(it.id)}
                        style={[styles.pickerItem, active && styles.pickerItemActive]}
                        onPress={() => {
                          setSelectedEventType(it);
                          setEventPickerVisible(false);
                        }}
                      >
                        <Text style={[styles.pickerItemText, active && styles.pickerItemTextActive]} numberOfLines={1}>
                          {it.label}
                        </Text>
                        {active ? <Icon name="checkmark" size={18} color={COLORS.primary} /> : null}
                      </TouchableOpacity>
                    );
                  })
                ) : (
                  <Text style={styles.metaMuted}>No event types</Text>
                )}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </Modal>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#eef2f7' },
  container: { flex: 1, backgroundColor: '#eef2f7' },
  header: { backgroundColor: '#15803d', paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' },
  headerTitle: { flex: 1, color: '#ffffff', fontSize: 14, fontWeight: '900' },
  headerClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },

  body: { flex: 1, padding: 14 },
  incidentBody: { flex: 1, flexDirection: 'row', gap: 14 },
  incidentBodyNarrow: { flexDirection: 'column' },
  incidentLeft: { flex: 1.35, minWidth: 420 },
  incidentLeftNarrow: { minWidth: '100%', flex: 1 },
  screenshotCard: { flex: 1, backgroundColor: '#0b1220', borderRadius: 10, overflow: 'hidden' },
  screenshotImg: { width: '100%', height: '100%' },
  screenshotHint: { marginTop: 10, fontSize: 11, color: '#374151', fontWeight: '800' },

  incidentRight: { flex: 1, backgroundColor: '#eef2f7' },
  incidentRightNarrow: { flex: 1, marginTop: 8 },
  incidentRightContent: { paddingBottom: 12 },

  sectionLabel: { color: '#111827', fontSize: 12, fontWeight: '900', marginBottom: 8 },
  req: { color: '#dc2626' },
  dropdown: { height: 44, borderRadius: 10, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#d1d5db', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  dropdownText: { color: '#111827', fontSize: 12, fontWeight: '800', flex: 1, marginRight: 10 },

  sectionTitle: { color: '#111827', fontSize: 12, fontWeight: '900', marginBottom: 8, marginTop: 6 },
  sectionTitleSpaced: { marginTop: 16 },
  infoCard: { backgroundColor: '#ffffff', borderRadius: 10, borderWidth: 1, borderColor: '#e5e7eb', padding: 12 },
  infoRow: { color: '#111827', fontSize: 11, fontWeight: '800', marginBottom: 6 },
  metaMuted: { color: '#6b7280', fontSize: 12, fontWeight: '800' },

  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, paddingHorizontal: 14, paddingVertical: 14, backgroundColor: '#eef2f7', borderTopWidth: 1, borderTopColor: '#e5e7eb' },
  actionBtn: { minWidth: 150, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  actionBtnPrimary: { backgroundColor: '#16a34a' },
  actionBtnSecondary: { backgroundColor: '#6b7280' },
  actionBtnDisabled: { opacity: 0.55 },
  actionBtnText: { fontSize: 13, fontWeight: '900' },
  actionBtnTextPrimary: { color: '#ffffff' },
  actionBtnTextSecondary: { color: '#ffffff' },

  pickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 14 },
  pickerSheet: { width: '96%', maxWidth: 520, backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', alignSelf: 'center' },
  pickerHeader: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#e5e7eb', flexDirection: 'row', alignItems: 'center' },
  pickerTitle: { flex: 1, fontSize: 13, fontWeight: '900', color: '#111827' },
  pickerClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#f3f4f6', alignItems: 'center', justifyContent: 'center' },
  pickerList: { maxHeight: 420 },
  pickerListContent: { paddingVertical: 8 },
  pickerItem: { paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerItemActive: { backgroundColor: '#eff6ff' },
  pickerItemText: { color: '#111827', fontSize: 12, fontWeight: '800', flex: 1, marginRight: 10 },
  pickerItemTextActive: { color: '#0f172a' },
});

export default IncidentFromScreenshotScreen;
