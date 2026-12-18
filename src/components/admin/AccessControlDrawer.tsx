import * as React from 'react'
import { toast } from 'sonner'
import {
  AlertCircle,
  Check,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { atlasApi } from '@/lib/atlasApi'
import { cn } from '@/lib/format'
import {
  ALL_ATLAS_PERMISSIONS,
  type AdminUserItem,
  type AuthRole,
} from '@/types/atlas'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const ROLE_OPTIONS: { value: AuthRole; label: string }[] = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'SUB_ADMIN', label: 'Sub-Admin' },
  { value: 'ANALYST', label: 'Analyst' },
  { value: 'VIEWER', label: 'Viewer' },
]

const DEFAULT_PERMS_BY_ROLE: Record<AuthRole, string[]> = {
  SUPER_ADMIN: ALL_ATLAS_PERMISSIONS.map((p) => p.id),
  ADMIN: ALL_ATLAS_PERMISSIONS.map((p) => p.id),
  SUB_ADMIN: [
    'VIEW_WORKBENCH',
    'UPLOAD_WORKBOOK',
    'DELETE_OWN_WORKBOOK',
    'EXPORT_REPORTS',
    'EDIT_PORTFOLIO_ALIASES',
    'VIEW_AUDIT_TRAIL',
    'RUN_RECONCILIATION',
  ],
  ANALYST: [
    'VIEW_WORKBENCH',
    'UPLOAD_WORKBOOK',
    'DELETE_OWN_WORKBOOK',
    'EXPORT_REPORTS',
    'RUN_RECONCILIATION',
  ],
  VIEWER: ['VIEW_WORKBENCH'],
}

export function roleBadgeClass(role: AuthRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'bg-brand text-white'
    case 'ADMIN':
      return 'bg-brand-soft text-brand-text border border-brand/25'
    case 'SUB_ADMIN':
      return 'bg-success-soft text-success'
    case 'ANALYST':
      return 'bg-warning-soft text-warning'
    default:
      return 'bg-surface-subtle text-ink-secondary border border-border'
  }
}

export function AccessControlDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const currentUser = useAtlasStore((s) => s.user)
  const [users, setUsers] = React.useState<AdminUserItem[]>([])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null)

  // Add User form state
  const [showAddForm, setShowAddForm] = React.useState(false)
  const [newEmail, setNewEmail] = React.useState('')
  const [newUsername, setNewUsername] = React.useState('')
  const [newDisplayName, setNewDisplayName] = React.useState('')
  const [newPassword, setNewPassword] = React.useState('')
  const [newRole, setNewRole] = React.useState<AuthRole>('ANALYST')
  const [creating, setCreating] = React.useState(false)

  // Inline Reset Password state
  const [resetTargetId, setResetTargetId] = React.useState<string | null>(null)
  const [resetPasswordValue, setResetPasswordValue] = React.useState('')

  // Inline Delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null)

  const fetchUsers = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await atlasApi.listUsers()
      setUsers(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user directory.')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (open) {
      void fetchUsers()
    } else {
      setShowAddForm(false)
      setResetTargetId(null)
      setConfirmDeleteId(null)
    }
  }, [open, fetchUsers])

  const handleToggleStatus = async (target: AdminUserItem, nextActive: boolean) => {
    if (!target.canEdit) return
    setBusyUserId(target.id)
    try {
      const updated = await atlasApi.updateUserStatus(target.id, nextActive)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
      toast.success(`${target.displayName} ${nextActive ? 'activated' : 'deactivated'}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update user status.')
    } finally {
      setBusyUserId(null)
    }
  }

  const handleTogglePermission = async (
    target: AdminUserItem,
    permId: string,
    enabled: boolean,
  ) => {
    if (!target.canEdit) return
    const nextPerms = enabled
      ? Array.from(new Set([...target.permissions, permId]))
      : target.permissions.filter((p) => p !== permId)

    setBusyUserId(target.id)
    try {
      const updated = await atlasApi.updateUserPermissions(target.id, nextPerms)
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)))
      toast.success(`Updated permissions for ${target.displayName}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update permissions.')
    } finally {
      setBusyUserId(null)
    }
  }

  const handleCreateUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!newEmail.trim() || !newUsername.trim() || !newDisplayName.trim() || newPassword.length < 8) {
      toast.error('Fill all required fields (password must be at least 8 characters).')
      return
    }

    setCreating(true)
    try {
      const created = await atlasApi.createUser({
        email: newEmail.trim(),
        username: newUsername.trim(),
        displayName: newDisplayName.trim(),
        password: newPassword,
        role: newRole,
        permissions: DEFAULT_PERMS_BY_ROLE[newRole],
      })
      setUsers((prev) => [...prev, created])
      setNewEmail('')
      setNewUsername('')
      setNewDisplayName('')
      setNewPassword('')
      setNewRole('ANALYST')
      setShowAddForm(false)
      toast.success(`Created account for ${created.displayName}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create user.')
    } finally {
      setCreating(false)
    }
  }

  const handleResetPassword = async (target: AdminUserItem) => {
    if (resetPasswordValue.length < 8) {
      toast.error('New password must be at least 8 characters.')
      return
    }
    setBusyUserId(target.id)
    try {
      await atlasApi.resetUserPassword(target.id, resetPasswordValue)
      setResetTargetId(null)
      setResetPasswordValue('')
      toast.success(`Password reset for ${target.displayName}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset password.')
    } finally {
      setBusyUserId(null)
    }
  }

  const handleDeleteUser = async (target: AdminUserItem) => {
    setBusyUserId(target.id)
    try {
      await atlasApi.deleteUser(target.id)
      setUsers((prev) => prev.filter((u) => u.id !== target.id))
      setConfirmDeleteId(null)
      toast.success(`Removed user ${target.displayName}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user.')
    } finally {
      setBusyUserId(null)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <div className="flex items-center justify-between gap-2">
            <div>
              <SheetTitle className="flex items-center gap-2 text-sm font-semibold">
                <Shield className="h-4 w-4 text-brand-text" />
                <span>Access Control &amp; Team Roles</span>
              </SheetTitle>
              <SheetDescription className="text-xs">
                Manage Sarv Biolabs user accounts, hierarchy status, and granular permissions.
              </SheetDescription>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void fetchUsers()}
                disabled={loading}
                aria-label="Refresh users"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              </Button>
              <Button
                variant={showAddForm ? 'secondary' : 'default'}
                size="sm"
                onClick={() => setShowAddForm((v) => !v)}
                className="h-8 gap-1.5 text-xs"
              >
                {showAddForm ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                <span>{showAddForm ? 'Close' : 'Add User'}</span>
              </Button>
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-4 p-4">
            {/* Add User Form */}
            {showAddForm && (
              <form
                onSubmit={handleCreateUser}
                className="space-y-3 rounded-xl border border-brand/30 bg-brand-soft/20 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-ink">Create New Team Account</h4>
                  <Badge variant="outline" className="text-[10px]">
                    Default role permissions applied
                  </Badge>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-ink-secondary">
                      Full Name
                    </label>
                    <Input
                      value={newDisplayName}
                      onChange={(e) => setNewDisplayName(e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-ink-secondary">
                      Username
                    </label>
                    <Input
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="e.g. priya"
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-ink-secondary">
                      Email Address
                    </label>
                    <Input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="priya@sarvbiolabs.com"
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-ink-secondary">
                      Initial Password
                    </label>
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      minLength={8}
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-ink-secondary">Role:</span>
                    <Select
                      value={newRole}
                      onValueChange={(val) => {
                        if (val) setNewRole(val as AuthRole)
                      }}
                    >
                      <SelectTrigger size="sm" className="w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map((r) => (
                          <SelectItem key={r.value} value={r.value}>
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button type="submit" size="sm" disabled={creating} className="h-8 gap-1.5 text-xs">
                    {creating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Create Account</span>
                  </Button>
                </div>
              </form>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {loading && users.length === 0 ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-36 w-full rounded-xl" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {users.map((item) => {
                  const isBusy = busyUserId === item.id
                  const isSelf = currentUser?.id === item.id
                  const editable = item.canEdit

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'rounded-xl border p-3.5 atlas-transition',
                        item.active
                          ? 'border-border bg-surface'
                          : 'border-border/60 bg-surface-subtle/50 opacity-75',
                      )}
                    >
                      {/* User Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-ink">
                              {item.displayName}
                            </span>
                            {isSelf && (
                              <Badge variant="outline" className="px-1.5 text-[10px]">
                                You
                              </Badge>
                            )}
                            <Badge
                              variant="secondary"
                              className={cn('px-1.5 text-[10px] font-semibold', roleBadgeClass(item.role))}
                            >
                              {item.role}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="px-1.5 text-[10px] text-ink-muted tabular-nums"
                            >
                              Rank {item.hierarchyRank}
                            </Badge>
                            {!editable && (
                              <Badge
                                variant="outline"
                                className="gap-1 border-warning/40 bg-warning-soft/40 px-1.5 text-[10px] text-warning"
                              >
                                <Lock className="h-2.5 w-2.5" />
                                Read-only
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {item.email} · @{item.username}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                            <span>{item.active ? 'Active' : 'Disabled'}</span>
                            <Switch
                              size="sm"
                              checked={item.active}
                              disabled={!editable || isBusy || isSelf}
                              onCheckedChange={(checked) =>
                                void handleToggleStatus(item, Boolean(checked))
                              }
                              aria-label={`Toggle active status for ${item.displayName}`}
                            />
                          </label>
                        </div>
                      </div>

                      <Separator className="my-3" />

                      {/* Granular Permissions Matrix */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {ALL_ATLAS_PERMISSIONS.map((perm) => {
                          const hasPerm =
                            item.role === 'SUPER_ADMIN' || item.permissions.includes(perm.id)
                          return (
                            <label
                              key={perm.id}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]',
                                editable && item.role !== 'SUPER_ADMIN'
                                  ? 'cursor-pointer border-border/80 bg-surface-subtle/35 hover:bg-surface-subtle/70'
                                  : 'cursor-not-allowed border-border/50 bg-surface-subtle/20 opacity-75',
                              )}
                            >
                              <span className="truncate font-medium text-ink" title={perm.description}>
                                {perm.label}
                              </span>
                              <Switch
                                size="sm"
                                checked={hasPerm}
                                disabled={!editable || isBusy || item.role === 'SUPER_ADMIN'}
                                onCheckedChange={(checked) =>
                                  void handleTogglePermission(item, perm.id, Boolean(checked))
                                }
                                aria-label={`${perm.label} for ${item.displayName}`}
                              />
                            </label>
                          )
                        })}
                      </div>

                      {/* Inline Admin Actions for Editable Users */}
                      {editable && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                          {resetTargetId === item.id ? (
                            <div className="flex flex-1 flex-wrap items-center gap-1.5">
                              <Input
                                type="password"
                                value={resetPasswordValue}
                                onChange={(e) => setResetPasswordValue(e.target.value)}
                                placeholder="New password (min 8 chars)"
                                className="h-7 max-w-[220px] text-xs"
                                disabled={isBusy}
                              />
                              <Button
                                size="xs"
                                variant="default"
                                disabled={isBusy || resetPasswordValue.length < 8}
                                onClick={() => void handleResetPassword(item)}
                              >
                                <Check className="h-3 w-3" />
                                Save
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => {
                                  setResetTargetId(null)
                                  setResetPasswordValue('')
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => {
                                setResetTargetId(item.id)
                                setResetPasswordValue('')
                              }}
                            >
                              <KeyRound className="h-3 w-3" />
                              Reset Password
                            </Button>
                          )}

                          {!isSelf && (
                            confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-danger">Delete user?</span>
                                <Button
                                  size="xs"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteUser(item)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="xs"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="text-ink-muted hover:text-danger"
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </Button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
