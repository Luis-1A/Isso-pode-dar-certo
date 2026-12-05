import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { AUTHORIZED_ADMIN_EMAIL, useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { adminsService } from '../../services/admins/adminsService';
import {
  ADMIN_PERMISSION_LABELS,
  ALL_ADMIN_PERMISSIONS,
  KITCHEN_FORBIDDEN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  STAFF_ROLE_LABELS,
} from '../../utils/rbac';
import type { AdminRecord, StaffRole } from '../../types/domain';
import type { AdminPermission } from '../../types/modules';
import { Badge, Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/Feedback';

const ASSIGNABLE_ROLES: StaffRole[] = ['kitchen', 'attendant', 'cashier', 'manager', 'owner'];

export function AdminStaffPage() {
  const { user, sendAdminPasswordReset } = useAuth();
  const { showToast } = useToast();
  const [staff, setStaff] = useState<AdminRecord[]>([]);
  const [editing, setEditing] = useState<AdminRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = adminsService.subscribeAdmins(setStaff);
    return () => unsub();
  }, []);

  const openNew = () => {
    setIsNew(true);
    setEditing({
      uid: '',
      email: '',
      displayName: '',
      role: 'kitchen',
      permissions: [...ROLE_DEFAULT_PERMISSIONS.kitchen],
      active: true,
    });
  };

  const openEdit = (member: AdminRecord) => {
    setIsNew(false);
    const normalizedRole = (member.role === 'admin' ? 'owner' : member.role) as StaffRole;
    setEditing({
      ...member,
      role: normalizedRole,
      permissions:
        member.permissions && member.permissions.length > 0
          ? [...member.permissions]
          : [...ROLE_DEFAULT_PERMISSIONS[normalizedRole]],
    });
  };

  const handleRoleChange = (nextRole: StaffRole) => {
    if (!editing) return;
    setEditing({
      ...editing,
      role: nextRole,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[nextRole]],
    });
  };

  const togglePermission = (perm: AdminPermission) => {
    if (!editing) return;
    const role = editing.role as StaffRole;
    if (role === 'kitchen' && KITCHEN_FORBIDDEN_PERMISSIONS.has(perm)) return;
    if (role !== 'owner' && perm === 'staff') return;

    const current = new Set(editing.permissions ?? []);
    if (current.has(perm)) current.delete(perm);
    else current.add(perm);
    setEditing({ ...editing, permissions: Array.from(current) });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.uid.trim() || !editing.email.trim()) {
      showToast({
        tone: 'error',
        title: 'Informe o UID do Firebase Auth e o e-mail do funcionário',
      });
      return;
    }

    setSaving(true);
    try {
      const role = (editing.role === 'admin' ? 'owner' : editing.role) as StaffRole;
      if (isNew) {
        await adminsService.saveStaffPermission({
          uid: editing.uid,
          email: editing.email,
          displayName: editing.displayName,
          role,
          permissions: editing.permissions,
          active: editing.active,
        });
      } else {
        await adminsService.updateStaffPermission(editing.uid, {
          displayName: editing.displayName,
          role,
          permissions: editing.permissions,
          active: editing.active,
        });
      }
      showToast({ tone: 'success', title: 'Permissões do funcionário salvas' });
      setEditing(null);
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Erro ao salvar funcionário',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (member: AdminRecord) => {
    if (member.uid === user?.uid || member.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL) {
      showToast({ tone: 'error', title: 'O proprietário principal não pode ser removido.' });
      return;
    }
    await adminsService.removeStaffPermission(member.uid);
    showToast({ tone: 'success', title: 'Acesso removido' });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#292524] dark:text-stone-100">
            Equipe e Permissões
          </h1>
          <p className="text-sm text-[#78716C] dark:text-stone-400">
            Controle quais áreas cada função da equipe pode visualizar e operar com segurança no servidor.
          </p>
        </div>

        <Button onClick={openNew}>
          <Plus className="w-4 h-4" />
          Adicionar funcionário
        </Button>
      </div>

      <Card className="bg-orange-50/50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/50">
        <div className="flex items-start gap-3 text-xs text-[#292524] dark:text-stone-200 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Proprietário principal protegido: {AUTHORIZED_ADMIN_EMAIL}</p>
            <p className="text-[#78716C] dark:text-stone-400">
              Para liberar um novo membro da equipe, o usuário precisa ter conta verificada no Firebase Authentication (copie o UID em Authentication → Users) e receber uma função abaixo.
            </p>
          </div>
        </div>
      </Card>

      {staff.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="w-5 h-5" />}
          title="Nenhum funcionário cadastrado além do proprietário"
          description="Adicione atendentes, cozinheiros, caixas ou gerentes definindo suas permissões."
        />
      ) : (
        <Card padding="none" className="divide-y divide-[#E7E5E4] dark:divide-stone-800 overflow-hidden">
          {staff.map((member) => {
            const roleKey = (member.role === 'admin' ? 'owner' : member.role) as StaffRole;
            const permCount = member.permissions?.length ?? ROLE_DEFAULT_PERMISSIONS[roleKey].length;
            return (
              <div
                key={member.uid}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[#292524] dark:text-stone-100">
                      {member.displayName || member.email}
                    </span>
                    <Badge tone={roleKey === 'owner' ? 'accent' : 'info'}>
                      {STAFF_ROLE_LABELS[roleKey]}
                    </Badge>
                    <Badge tone={member.active ? 'success' : 'neutral'}>
                      {member.active ? 'Ativo' : 'Bloqueado'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#78716C] truncate">
                    {member.email} · UID: <span className="font-mono-tabular">{member.uid}</span> · {permCount} permissões
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void sendAdminPasswordReset(member.email);
                      showToast({
                        tone: 'success',
                        title: `E-mail de acesso enviado para ${member.email}`,
                      });
                    }}
                  >
                    Redefinir senha
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEdit(member)}>
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Remover acesso"
                    onClick={() => void handleRemove(member)}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? 'Novo membro da equipe' : 'Editar permissões'}
        maxWidthClass="max-w-2xl"
      >
        {editing && (
          <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="UID do Firebase Authentication"
                required
                disabled={!isNew}
                value={editing.uid}
                onChange={(e) => setEditing({ ...editing, uid: e.target.value })}
                placeholder="Ex.: xY7z9..."
              />
              <Input
                label="E-mail da conta"
                type="email"
                required
                disabled={!isNew}
                value={editing.email}
                onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                placeholder="colaborador@pizzaria.com"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Nome de exibição"
                value={editing.displayName ?? ''}
                onChange={(e) => setEditing({ ...editing, displayName: e.target.value })}
                placeholder="Ex.: João (Cozinha)"
              />
              <Select
                label="Função principal"
                value={editing.role === 'admin' ? 'owner' : editing.role}
                onChange={(e) => handleRoleChange(e.target.value as StaffRole)}
                options={ASSIGNABLE_ROLES.map((r) => ({
                  value: r,
                  label: STAFF_ROLE_LABELS[r],
                }))}
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="w-4 h-4 accent-[#F97316]"
              />
              Acesso ativo ao painel
            </label>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#78716C]">
                Permissões habilitadas para este perfil
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALL_ADMIN_PERMISSIONS.map((perm) => {
                  const role = (editing.role === 'admin' ? 'owner' : editing.role) as StaffRole;
                  const lockedOff =
                    (role === 'kitchen' && KITCHEN_FORBIDDEN_PERMISSIONS.has(perm)) ||
                    (role !== 'owner' && perm === 'staff');
                  const checked = !lockedOff && (editing.permissions ?? []).includes(perm);
                  return (
                    <label
                      key={perm}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                        lockedOff
                          ? 'opacity-45 cursor-not-allowed border-[#E7E5E4] bg-[#F7F8FA] dark:border-stone-800 dark:bg-stone-900'
                          : 'cursor-pointer border-[#E7E5E4] dark:border-stone-800 hover:bg-[#F7F8FA] dark:hover:bg-stone-800/40'
                      }`}
                    >
                      <span className="font-medium text-[#292524] dark:text-stone-200">
                        {ADMIN_PERMISSION_LABELS[perm]}
                      </span>
                      <input
                        type="checkbox"
                        disabled={lockedOff}
                        checked={checked}
                        onChange={() => togglePermission(perm)}
                        className="w-4 h-4 accent-[#F97316]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E7E5E4] dark:border-stone-800">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancelar
              </Button>
              <Button type="submit" loading={saving}>
                Salvar permissões
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
