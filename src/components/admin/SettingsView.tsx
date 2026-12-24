import React, { useEffect, useState } from 'react';
import type { AppSettings, SafeUser } from '../../../shared/types.ts';
import { apiRequest, can, formatDateTime } from '../../lib/api.ts';
import { btnPrimaryCls, inputCls, labelCls } from '../ui/Primitives.tsx';

export function SettingsView({
  user,
  onNotify,
}: {
  user: SafeUser;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const canEdit = can(user, 'settings', 'edit');

  useEffect(() => {
    apiRequest<{ settings: AppSettings }>('/api/settings')
      .then((res) => setSettings(res.settings))
      .catch((err) => onNotify('error', err instanceof Error ? err.message : 'Unable to load settings.'))
      .finally(() => setLoading(false));
  }, [onNotify]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: AppSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          organizationName: settings.organizationName,
          plantLocation: settings.plantLocation,
          sessionTimeoutMinutes: settings.sessionTimeoutMinutes,
          sessionWarningMinutes: settings.sessionWarningMinutes,
          maxFailedLoginAttempts: settings.maxFailedLoginAttempts,
          lockoutDurationMinutes: settings.lockoutDurationMinutes,
          defaultStandardMoisture: settings.defaultStandardMoisture,
        }),
      });
      setSettings(res.settings);
      onNotify('success', 'Application settings updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return <div className="py-12 text-center text-xs text-[#334155]">Loading settings...</div>;
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
          Application Settings
        </h1>
        <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
          Configure organization metadata, inactivity session limits, and brute-force protection thresholds.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Organization Name</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={settings.organizationName}
              onChange={(e) => setSettings({ ...settings, organizationName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Plant Location</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={settings.plantLocation}
              onChange={(e) => setSettings({ ...settings, plantLocation: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Inactivity Session Timeout (minutes)</label>
            <input
              type="number"
              min={5}
              max={60}
              required
              disabled={!canEdit}
              value={settings.sessionTimeoutMinutes}
              onChange={(e) => setSettings({ ...settings, sessionTimeoutMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Session Warning Lead Time (minutes)</label>
            <input
              type="number"
              min={1}
              max={10}
              required
              disabled={!canEdit}
              value={settings.sessionWarningMinutes}
              onChange={(e) => setSettings({ ...settings, sessionWarningMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Max Failed Login Attempts</label>
            <input
              type="number"
              min={3}
              max={15}
              required
              disabled={!canEdit}
              value={settings.maxFailedLoginAttempts}
              onChange={(e) => setSettings({ ...settings, maxFailedLoginAttempts: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Account Lockout Duration (minutes)</label>
            <input
              type="number"
              min={1}
              max={60}
              required
              disabled={!canEdit}
              value={settings.lockoutDurationMinutes}
              onChange={(e) => setSettings({ ...settings, lockoutDurationMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Default Standard Moisture (%)</label>
            <input
              type="number"
              step="0.1"
              min={0}
              max={40}
              required
              disabled={!canEdit}
              value={settings.defaultStandardMoisture}
              onChange={(e) => setSettings({ ...settings, defaultStandardMoisture: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Production PostgreSQL Target</label>
            <input type="text" disabled value={settings.databaseTargetName} className={`${inputCls} font-mono`} />
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B] text-xs text-[#334155] dark:text-[#CBD5E1]">
          <span>Last updated by {settings.updatedBy} on {formatDateTime(settings.updatedAt)}</span>
          {canEdit && (
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
