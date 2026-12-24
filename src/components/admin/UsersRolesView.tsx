import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Shield, Trash2, UserCog } from 'lucide-react';
import {
  APP_MODULES,
  PERMISSION_ACTIONS,
  type ModuleKey,
  type ModulePermissions,
  type OverrideState,
  type PermissionAction,
  type RoleRecord,
  type SafeUser,
  type UserAccountStatus,
  type UserPermissionOverrides,
} from '../../../shared/types.ts';
import { apiRequest, can, formatDateTime } from '../../lib/api.ts';
import { downloadCsv, matchesDateRange, todayFileStamp } from '../../lib/csv.ts';
import { ModuleFilterBar } from '../ui/ModuleFilterBar.tsx';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  ConfirmDialog,
  inputCls,
  labelCls,
  Modal,
  StatusLabel,
} from '../ui/Primitives.tsx';

function emptyMatrix(): ModulePermissions {
  const m = {} as ModulePermissions;
  for (const mod of APP_MODULES) {
    m[mod.key] = {};
    for (const act of PERMISSION_ACTIONS) {
      m[mod.key][act.key] = false;
    }
  }
  return m;
}

export function UsersRolesView({
  user: currentUser,
  onNotify,
}: {
  user: SafeUser;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // User modals
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SafeUser | null>(null);
  const [uForm, setUForm] = useState({
    username: '',
    fullName: '',
    email: '',
    department: 'Quality Control',
    password: '',
    roleIds: ['role-standard'],
    status: 'active' as UserAccountStatus,
  });

  // Reset Password modal
  const [resetTarget, setResetTarget] = useState<SafeUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  // Per-user Overrides modal
  const [overrideTarget, setOverrideTarget] = useState<SafeUser | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<UserPermissionOverrides>({});

  // Archive confirm
  const [archiveTarget, setArchiveTarget] = useState<SafeUser | null>(null);

  // Role modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [rName, setRName] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rMatrix, setRMatrix] = useState<ModulePermissions>(emptyMatrix());
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<RoleRecord | null>(null);

  const canCreate = can(currentUser, 'users_roles', 'create');
  const canEdit = can(currentUser, 'users_roles', 'edit');
  const canManage = can(currentUser, 'users_roles', 'manage');
  const canDelete = can(currentUser, 'users_roles', 'delete');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ users: SafeUser[]; roles: RoleRecord[] }>('/api/admin/users');
      setUsers(res.users);
      setRoles(res.roles);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load users and roles.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const openCreateUser = () => {
    setEditingUser(null);
    setUForm({
      username: '',
      fullName: '',
      email: '',
      department: 'Quality Control',
      password: '',
      roleIds: [roles.find((r) => r.id === 'role-standard')?.id || roles[0]?.id || ''],
      status: 'active',
    });
    setUserModalOpen(true);
  };

  const openEditUser = (u: SafeUser) => {
    setEditingUser(u);
    setUForm({
      username: u.username,
      fullName: u.fullName,
      email: u.email,
      department: u.department,
      password: '',
      roleIds: [...u.roleIds],
      status: u.status,
    });
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingUser) {
        await apiRequest(`/api/admin/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: uForm.fullName,
            email: uForm.email,
            department: uForm.department,
            roleIds: uForm.roleIds,
            status: uForm.status,
          }),
        });
        onNotify('success', `User ${editingUser.username} updated.`);
      } else {
        await apiRequest('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(uForm),
        });
        onNotify('success', `User ${uForm.username} created.`);
      }
      setUserModalOpen(false);
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save user.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/api/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      onNotify('success', `Password reset for ${resetTarget.username}. Active sessions terminated.`);
      setResetTarget(null);
      setResetPassword('');
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to reset password.');
    }
  };

  const handleSaveOverrides = async () => {
    if (!overrideTarget) return;
    try {
      await apiRequest(`/api/admin/users/${overrideTarget.id}/overrides`, {
        method: 'PUT',
        body: JSON.stringify({ permissionOverrides: overrideDraft }),
      });
      onNotify('success', `Permission overrides saved for ${overrideTarget.username}.`);
      setOverrideTarget(null);
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save overrides.');
    }
  };

  const handleArchiveUser = async () => {
    if (!archiveTarget) return;
    try {
      await apiRequest(`/api/admin/users/${archiveTarget.id}`, { method: 'DELETE' });
      onNotify('success', `Account ${archiveTarget.username} archived. Audit history preserved.`);
      setArchiveTarget(null);
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to archive user.');
      setArchiveTarget(null);
    }
  };

  const openCreateRole = () => {
    setEditingRole(null);
    setRName('');
    setRDesc('');
    setRMatrix(emptyMatrix());
    setRoleModalOpen(true);
  };

  const openEditRole = (role: RoleRecord) => {
    setEditingRole(role);
    setRName(role.name);
    setRDesc(role.description);
    const cloned = emptyMatrix();
    for (const mod of APP_MODULES) {
      for (const act of PERMISSION_ACTIONS) {
        cloned[mod.key][act.key] = Boolean(role.permissions?.[mod.key]?.[act.key]);
      }
    }
    setRMatrix(cloned);
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRole) {
        await apiRequest(`/api/admin/roles/${editingRole.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: rName, description: rDesc, permissions: rMatrix }),
        });
        onNotify('success', `Role "${rName}" updated.`);
      } else {
        await apiRequest('/api/admin/roles', {
          method: 'POST',
          body: JSON.stringify({ name: rName, description: rDesc, permissions: rMatrix }),
        });
        onNotify('success', `Custom role "${rName}" created.`);
      }
      setRoleModalOpen(false);
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save role.');
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteRoleTarget) return;
    try {
      await apiRequest(`/api/admin/roles/${deleteRoleTarget.id}`, { method: 'DELETE' });
      onNotify('success', `Role "${deleteRoleTarget.name}" deleted.`);
      setDeleteRoleTarget(null);
      await fetchAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete role.');
      setDeleteRoleTarget(null);
    }
  };

  const toggleMatrixCell = (mod: ModuleKey, act: PermissionAction) => {
    setRMatrix((prev) => ({
      ...prev,
      [mod]: { ...prev[mod], [act]: !prev[mod][act] },
    }));
  };

  const cycleOverride = (mod: ModuleKey, act: PermissionAction) => {
    setOverrideDraft((prev) => {
      const current: OverrideState = prev[mod]?.[act] || 'inherit';
      const next: OverrideState = current === 'inherit' ? 'allow' : current === 'allow' ? 'deny' : 'inherit';
      return {
        ...prev,
        [mod]: { ...(prev[mod] || {}), [act]: next },
      };
    });
  };

  useEffect(() => {
    setSearch('');
    setCategoryFilter('all');
    setFromDate('');
    setToDate('');
  }, [tab]);

  const roleFilterOptions = useMemo(
    () => roles.map((r) => ({ value: r.id, label: r.name })),
    [roles]
  );

  const filteredUsers = useMemo(() => {
    const s = search.trim().toLowerCase();
    return users.filter((u) => {
      if (categoryFilter !== 'all' && !u.roleIds.includes(categoryFilter)) return false;
      if (!matchesDateRange(u.lastLoginAt || u.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        u.username.toLowerCase().includes(s) ||
        u.fullName.toLowerCase().includes(s) ||
        u.email.toLowerCase().includes(s) ||
        u.department.toLowerCase().includes(s) ||
        u.roles.some((r) => r.name.toLowerCase().includes(s))
      );
    });
  }, [users, search, categoryFilter, fromDate, toDate]);

  const filteredRoles = useMemo(() => {
    const s = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (categoryFilter === 'system' && !r.isSystem) return false;
      if (categoryFilter === 'custom' && r.isSystem) return false;
      if (!matchesDateRange(r.createdAt, fromDate, toDate)) return false;
      if (!s) return true;
      return (
        r.name.toLowerCase().includes(s) ||
        r.description.toLowerCase().includes(s)
      );
    });
  }, [roles, search, categoryFilter, fromDate, toDate]);

  const handleDownloadCsv = () => {
    const stamp = todayFileStamp();
    if (tab === 'users') {
      downloadCsv(
        `velora-users-${stamp}.csv`,
        ['Username', 'Full Name', 'Email', 'Department', 'Roles', 'Status', 'Last Login', 'Created At'],
        filteredUsers.map((u) => [
          u.username,
          u.fullName,
          u.email,
          u.department,
          u.roles.map((r) => r.name).join('; '),
          u.status,
          u.lastLoginAt || '',
          u.createdAt,
        ])
      );
    } else {
      downloadCsv(
        `velora-roles-${stamp}.csv`,
        ['Role Name', 'Type', 'Description', 'Created At'],
        filteredRoles.map((r) => [
          r.name,
          r.isSystem ? 'System' : 'Custom',
          r.description,
          r.createdAt,
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#F1F5F9]">
            Users & Role-Based Access Control
          </h1>
          <p className="mt-0.5 text-xs text-[#334155] dark:text-[#CBD5E1]">
            Manage user accounts, custom roles, 13-action module permissions, and individual user overrides.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#EAECEF] dark:bg-[#1E293B] rounded-md">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                tab === 'users' ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#F1F5F9] shadow-xs' : 'text-[#334155] dark:text-[#CBD5E1]'
              }`}
            >
              Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('roles')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                tab === 'roles' ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#F1F5F9] shadow-xs' : 'text-[#334155] dark:text-[#CBD5E1]'
              }`}
            >
              Roles ({roles.length})
            </button>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={tab === 'users' ? openCreateUser : openCreateRole}
              className={btnPrimaryCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tab === 'users' ? 'New User' : 'New Role'}</span>
            </button>
          )}
        </div>
      </div>

      <ModuleFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={tab === 'users' ? 'Search username, name, email, department...' : 'Search role name or description...'}
        qualityValue={categoryFilter}
        onQualityChange={setCategoryFilter}
        qualityLabel={tab === 'users' ? 'All Roles' : 'All Role Types'}
        qualityOptions={
          tab === 'users'
            ? roleFilterOptions
            : [
                { value: 'system', label: 'System Roles' },
                { value: 'custom', label: 'Custom Roles' },
              ]
        }
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        onDownloadCsv={handleDownloadCsv}
        csvDisabled={tab === 'users' ? filteredUsers.length === 0 : filteredRoles.length === 0}
        resultCount={tab === 'users' ? filteredUsers.length : filteredRoles.length}
      />

      {loading ? (
        <div className="py-12 text-center text-xs text-[#334155]">Loading access control records...</div>
      ) : tab === 'users' ? (
        <div className="bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] text-[#334155] dark:text-[#CBD5E1] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Username</th>
                  <th className="px-4 py-2.5 font-medium">Full Name</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Department</th>
                  <th className="px-4 py-2.5 font-medium">Roles</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Last Login</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[#334155] dark:text-[#CBD5E1]">
                      No users match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]">
                      <td className="px-4 py-3 font-mono font-semibold whitespace-nowrap">{u.username}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{u.fullName}</td>
                      <td className="px-4 py-3 text-[#334155] dark:text-[#CBD5E1]">{u.email}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{u.department}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{u.roles.map((r) => r.name).join(', ')}</td>
                      <td className="px-4 py-3"><StatusLabel status={u.status} /></td>
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-[#334155] dark:text-[#CBD5E1]">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditUser(u)}
                              className="p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] cursor-pointer"
                              title="Edit user"
                              aria-label={`Edit ${u.username}`}
                            >
                              <UserCog className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideTarget(u);
                                  setOverrideDraft(JSON.parse(JSON.stringify(u.permissionOverrides || {})));
                                }}
                                className="p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] cursor-pointer"
                                title="Permission overrides"
                                aria-label={`Overrides for ${u.username}`}
                              >
                                <Shield className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetPassword('');
                                }}
                                className="p-1.5 rounded hover:bg-[#EAECEF] dark:hover:bg-[#243041] cursor-pointer"
                                title="Reset password"
                                aria-label={`Reset password for ${u.username}`}
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canDelete && u.id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(u)}
                              className="p-1.5 rounded hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 text-[#B91C1C] cursor-pointer"
                              title="Archive user"
                              aria-label={`Archive ${u.username}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRoles.map((r) => (
            <div
              key={r.id}
              className="p-5 bg-white dark:bg-[#111827] border border-[#CBD5E1] dark:border-[#243041] rounded-lg flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F1F5F9]">{r.name}</h3>
                  <span className="text-[12.5px] text-[#334155] dark:text-[#CBD5E1]">
                    {r.isSystem ? 'System' : 'Custom'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                  {r.description || 'Custom permission profile.'}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                {canEdit && (
                  <button type="button" onClick={() => openEditRole(r)} className={btnSecondaryCls}>
                    Configure Matrix
                  </button>
                )}
                {canDelete && !r.isSystem && (
                  <button
                    type="button"
                    onClick={() => setDeleteRoleTarget(r)}
                    className="p-2 rounded-md text-[#B91C1C] hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/50 cursor-pointer"
                    aria-label={`Delete role ${r.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.username}` : 'Create New User Account'}
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!editingUser && (
              <div>
                <label className={labelCls}>Username</label>
                <input
                  type="text"
                  required
                  value={uForm.username}
                  onChange={(e) => setUForm((p) => ({ ...p, username: e.target.value }))}
                  className={inputCls}
                />
              </div>
            )}
            <div>
              <label className={labelCls}>Full Name</label>
              <input
                type="text"
                required
                value={uForm.fullName}
                onChange={(e) => setUForm((p) => ({ ...p, fullName: e.target.value }))}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input
                type="email"
                required
                value={uForm.email}
                onChange={(e) => setUForm((p) => ({ ...p, email: e.target.value }))}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Department</label>
              <input
                type="text"
                value={uForm.department}
                onChange={(e) => setUForm((p) => ({ ...p, department: e.target.value }))}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Account Status</label>
              <select
                value={uForm.status}
                onChange={(e) => setUForm((p) => ({ ...p, status: e.target.value as UserAccountStatus }))}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            {!editingUser && (
              <div>
                <label className={labelCls}>Initial Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={uForm.password}
                  onChange={(e) => setUForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Min 8 characters"
                  className={inputCls}
                />
              </div>
            )}
          </div>
          <div>
            <label className={labelCls}>Assigned Roles</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 border border-[#CBD5E1] dark:border-[#243041] rounded-md">
              {roles.map((r) => {
                const checked = uForm.roleIds.includes(r.id);
                return (
                  <label key={r.id} className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setUForm((p) => ({
                          ...p,
                          roleIds: checked ? p.roleIds.filter((id) => id !== r.id) : [...p.roleIds, r.id],
                        }))
                      }
                      className="accent-[#A61C24]"
                    />
                    <span>{r.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingUser ? 'Save Changes' : 'Create User'}</button>
          </div>
        </form>
      </Modal>

      {/* Role Permission Matrix Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={editingRole ? `Configure Role: ${editingRole.name}` : 'Create Custom Role'}
        description="Toggle granular module-level and action-level permissions (deny-by-default)."
        size="xl"
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Role Name</label>
              <input type="text" required value={rName} onChange={(e) => setRName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Description</label>
              <input type="text" value={rDesc} onChange={(e) => setRDesc(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="overflow-x-auto border border-[#CBD5E1] dark:border-[#243041] rounded-md">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-3 py-2 font-semibold sticky left-0 bg-[#F1F5F9] dark:bg-[#0B1120]">Module</th>
                  {PERMISSION_ACTIONS.map((a) => (
                    <th key={a.key} className="px-2 py-2 font-medium text-center whitespace-nowrap">{a.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {APP_MODULES.map((m) => (
                  <tr key={m.key}>
                    <td className="px-3 py-2 font-medium sticky left-0 bg-white dark:bg-[#111827] whitespace-nowrap">{m.label}</td>
                    {PERMISSION_ACTIONS.map((a) => (
                      <td key={a.key} className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(rMatrix[m.key]?.[a.key])}
                          onChange={() => toggleMatrixCell(m.key, a.key)}
                          className="accent-[#A61C24] cursor-pointer"
                          aria-label={`${m.label} ${a.label}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoleModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Role Permissions</button>
          </div>
        </form>
      </Modal>

      {/* User Overrides Modal */}
      <Modal
        open={Boolean(overrideTarget)}
        onClose={() => setOverrideTarget(null)}
        title={`Permission Overrides: ${overrideTarget?.username || ''}`}
        description="Click any cell to cycle: Inherit (—) → Allow (+) → Deny (×)."
        size="xl"
      >
        <div className="space-y-4">
          <div className="overflow-x-auto border border-[#CBD5E1] dark:border-[#243041] rounded-md">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F1F5F9] dark:bg-[#0B1120] border-b border-[#CBD5E1] dark:border-[#243041]">
                <tr>
                  <th className="px-3 py-2 font-semibold sticky left-0 bg-[#F1F5F9] dark:bg-[#0B1120]">Module</th>
                  {PERMISSION_ACTIONS.map((a) => (
                    <th key={a.key} className="px-2 py-2 font-medium text-center whitespace-nowrap">{a.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {APP_MODULES.map((m) => (
                  <tr key={m.key}>
                    <td className="px-3 py-2 font-medium sticky left-0 bg-white dark:bg-[#111827] whitespace-nowrap">{m.label}</td>
                    {PERMISSION_ACTIONS.map((a) => {
                      const state: OverrideState = overrideDraft[m.key]?.[a.key] || 'inherit';
                      return (
                        <td key={a.key} className="px-1 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => cycleOverride(m.key, a.key)}
                            className={`w-7 h-7 rounded font-mono text-xs font-semibold cursor-pointer ${
                              state === 'allow'
                                ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#14532D]/60 dark:text-[#4ADE80]'
                                : state === 'deny'
                                  ? 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#450A0A]/60 dark:text-[#F87171]'
                                  : 'bg-[#F3F4F6] text-[#64748B] dark:bg-[#222832]'
                            }`}
                            title={state}
                          >
                            {state === 'allow' ? '+' : state === 'deny' ? '×' : '—'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOverrideTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={handleSaveOverrides} className={btnPrimaryCls}>Save Overrides</button>
          </div>
        </div>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password: ${resetTarget?.username || ''}`}
        description="Resetting invalidates any active session for this account."
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className={labelCls}>New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Reset Password</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive User Account"
        message={`Archive "${archiveTarget?.username}"? The account will be deactivated immediately and its active session terminated, while all historical records and audit logs remain intact.`}
        confirmLabel="Archive"
        destructive
        onConfirm={handleArchiveUser}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteRoleTarget)}
        title="Delete Custom Role"
        message={`Delete role "${deleteRoleTarget?.name}"? Roles assigned to active users cannot be deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteRole}
        onCancel={() => setDeleteRoleTarget(null)}
      />
    </div>
  );
}
