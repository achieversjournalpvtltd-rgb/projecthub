import React, { useEffect, useState } from 'react';
import { MapPin, Clock, Save, Crosshair } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';

export default function AttendanceSettingsPage() {
  const { activeCompanyId } = useAuth();
  const [companyId, setCompanyId] = useState(null);
  const [companyName, setCompanyName] = useState('');
  const [policies, setPolicies] = useState({
    shiftStart: '09:00',
    shiftEnd: '18:00',
    graceMinutes: 10,
    workplaceLabel: '',
    workplaceLat: '',
    workplaceLng: '',
    permittedRadiusMeters: 200,
    outsideRadiusAction: 'flag',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadSettings = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/companies/attendance-settings');
      setCompanyId(data.companyId);
      setCompanyName(data.companyName || '');
      const p = data.policies || {};
      setPolicies({
        shiftStart: p.shiftStart || '09:00',
        shiftEnd: p.shiftEnd || '18:00',
        graceMinutes: p.graceMinutes ?? 10,
        workplaceLabel: p.workplaceLabel || '',
        workplaceLat: p.workplaceLat ?? '',
        workplaceLng: p.workplaceLng ?? '',
        permittedRadiusMeters: p.permittedRadiusMeters ?? 200,
        outsideRadiusAction: p.outsideRadiusAction || 'flag',
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load attendance settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
    const onSwitch = () => loadSettings();
    window.addEventListener('projecthub:company-switched', onSwitch);
    return () => window.removeEventListener('projecthub:company-switched', onSwitch);
  }, [activeCompanyId]);

  const useCurrentLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPolicies((prev) => ({
          ...prev,
          workplaceLat: Number(pos.coords.latitude.toFixed(6)),
          workplaceLng: Number(pos.coords.longitude.toFixed(6)),
        }));
        setMessage('Captured current workplace GPS coordinates.');
      },
      () => setError('Location permission denied. Please enable GPS to capture workplace coordinates.'),
      { enableHighAccuracy: true }
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) {
      setError('Please select a specific company workspace first.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { data } = await api.put('/companies/attendance-settings', policies);
      setMessage(data.message || 'Attendance settings saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save attendance settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner text="Loading attendance settings..." />;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Attendance Settings & Geo-Fence</h1>
        <p className="text-sm text-slate-500">
          Configure official reporting time, grace period, and approved workplace GPS radius for{' '}
          <strong>{companyName || 'your company'}</strong>.
        </p>
      </div>

      {message && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{message}</div>}
      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#163b76]">
            <Clock className="w-4 h-4" /> Official Reporting Time & Late Rule
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Official Check-In Time</label>
              <input
                type="time"
                value={policies.shiftStart}
                onChange={(e) => setPolicies({ ...policies, shiftStart: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Official Check-Out Time</label>
              <input
                type="time"
                value={policies.shiftEnd}
                onChange={(e) => setPolicies({ ...policies, shiftEnd: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Grace Period (minutes)</label>
              <input
                type="number"
                min={0}
                value={policies.graceMinutes}
                onChange={(e) => setPolicies({ ...policies, graceMinutes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#163b76]">
              <MapPin className="w-4 h-4" /> Approved Workplace Location & GPS Radius
            </div>
            <button
              type="button"
              onClick={useCurrentLocation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-[#163b76] hover:bg-blue-100 text-xs font-semibold"
            >
              <Crosshair className="w-3.5 h-3.5" /> Use Current Location
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Workplace Label / Address</label>
            <input
              value={policies.workplaceLabel}
              onChange={(e) => setPolicies({ ...policies, workplaceLabel: e.target.value })}
              placeholder="e.g., Head Office, Anna Nagar, Chennai"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Latitude</label>
              <input
                type="number"
                step="any"
                value={policies.workplaceLat}
                onChange={(e) => setPolicies({ ...policies, workplaceLat: e.target.value })}
                placeholder="13.0827"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Longitude</label>
              <input
                type="number"
                step="any"
                value={policies.workplaceLng}
                onChange={(e) => setPolicies({ ...policies, workplaceLng: e.target.value })}
                placeholder="80.2707"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Permitted Radius (meters)</label>
              <input
                type="number"
                min={10}
                max={50000}
                value={policies.permittedRadiusMeters}
                onChange={(e) => setPolicies({ ...policies, permittedRadiusMeters: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">When Employee is Outside Permitted Radius</label>
            <select
              value={policies.outsideRadiusAction}
              onChange={(e) => setPolicies({ ...policies, outsideRadiusAction: e.target.value })}
              className="w-full sm:w-80 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="flag">Flag for Administrator Review</option>
              <option value="reject">Strictly Reject Check-In</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#163b76] hover:bg-[#123264] text-white text-sm font-medium disabled:opacity-60"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
