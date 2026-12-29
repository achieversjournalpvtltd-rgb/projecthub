import React, { useEffect, useState } from 'react';
import { Save, Shield, UserCheck } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function SettingsPage() {
  const { user, setUser, hasRole } = useAuth();
  const { theme, setTheme } = useTheme();

  const [profile, setProfile] = useState({
    name: user?.name || '',
    jobTitle: user?.jobTitle || '',
    department: user?.department || '',
    currentPassword: '',
    newPassword: '',
  });
  const [sysSettings, setSysSettings] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => setSysSettings(res.data.settings))
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      const { data } = await api.put('/auth/me', {
        ...profile,
        themePreference: theme,
      });
      setUser(data.user);
      setProfile((prev) => ({ ...prev, currentPassword: '', newPassword: '' }));
      setMessage('Profile settings updated successfully.');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Failed to update profile.');
    }
  };

  const handleSaveSystem = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      const { data } = await api.put('/settings', sysSettings);
      setSysSettings(data.settings);
      setMessage('System settings saved.');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Failed to update system settings.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage your profile, theme preferences, and platform administration settings.
        </p>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-cyan-300 text-xs">
          {message}
        </div>
      )}

      {/* Profile Settings */}
      <form onSubmit={handleSaveProfile} className="card-surface p-6 space-y-4">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-indigo-500" />
          Profile & Appearance
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Theme Preference</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              className="input-field"
            >
              <option value="dark">Dark Theme</option>
              <option value="light">Light Professional Theme</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Job Title</label>
            <input
              type="text"
              value={profile.jobTitle}
              onChange={(e) => setProfile({ ...profile, jobTitle: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <input
              type="text"
              value={profile.department}
              onChange={(e) => setProfile({ ...profile, department: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Current Password (for password change)</label>
            <input
              type="password"
              value={profile.currentPassword}
              onChange={(e) => setProfile({ ...profile, currentPassword: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">New Password</label>
            <input
              type="password"
              value={profile.newPassword}
              onChange={(e) => setProfile({ ...profile, newPassword: e.target.value })}
              className="input-field"
            />
          </div>
        </div>
        <button type="submit" className="btn-primary">
          <Save className="w-4 h-4" />
          Save Profile
        </button>
      </form>

      {/* Admin System Settings */}
      {hasRole('Admin') && sysSettings && (
        <form onSubmit={handleSaveSystem} className="card-surface p-6 space-y-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-500" />
            Admin System Configuration
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Platform Name</label>
              <input
                type="text"
                value={sysSettings.platformName || 'ProjectHub'}
                onChange={(e) => setSysSettings({ ...sysSettings, platformName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Default Registration Role</label>
              <select
                value={sysSettings.defaultRegistrationRole || 'Developer'}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, defaultRegistrationRole: e.target.value })
                }
                className="input-field"
              >
                <option value="Developer">Developer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Max Upload Size (MB)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={sysSettings.maxUploadSizeMB || 25}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, maxUploadSizeMB: Number(e.target.value) })
                }
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deadline Warning Threshold (Days)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={sysSettings.deadlineWarningDays || 5}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, deadlineWarningDays: Number(e.target.value) })
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(sysSettings.allowSelfRegistration)}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, allowSelfRegistration: e.target.checked })
                }
                className="rounded text-indigo-600"
              />
              Allow Public Registration
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(sysSettings.enableVoiceAssistant)}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, enableVoiceAssistant: e.target.checked })
                }
                className="rounded text-indigo-600"
              />
              Enable Voice Assistant
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(sysSettings.enableAiAssistant)}
                onChange={(e) =>
                  setSysSettings({ ...sysSettings, enableAiAssistant: e.target.checked })
                }
                className="rounded text-indigo-600"
              />
              Enable AI Assistant
            </label>
          </div>

          <button type="submit" className="btn-primary">
            <Save className="w-4 h-4" />
            Save System Settings
          </button>
        </form>
      )}
    </div>
  );
}
