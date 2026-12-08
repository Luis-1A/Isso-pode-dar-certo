import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { deleteApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  sendEmailVerification,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { app } from '../../services/firebase/client';
import { adminsService } from '../../services/admins/adminsService';
import { formatFirestoreErrorMessage } from '../../core/errors/firestoreError';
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

function mapCreateAccountError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já está em uso por outra conta.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha precisa ter ao menos 6 caracteres.';
  }
  if (code === 'auth/invalid-email') {
    return 'Informe um e-mail válido.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O login por E-mail/Senha precisa estar ativado no Firebase Authentication.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
  }
  return err instanceof Error ? err.message : 'Não foi possível criar o acesso do funcionário.';
}

interface CreateStaffMemberInput {
  email: string;
  password: string;
  displayName?: string;
  role: StaffRole;
  permissions?: AdminPermission[];
  active: boolean;
}

// Cria o login no Firebase Auth com um app secundário (para não deslogar
// quem está criando o acesso), envia o e-mail de verificação e só então
// grava o registro em admins. Se qualquer etapa após a criação da conta
// falhar, a conta é removida para não deixar um login órfão sem registro.
async function createStaffMember(input: CreateStaffMemberInput): Promise<void> {
  const staleSecondary = getApps().find((a) => a.name === 'secondary');
  if (staleSecondary) {
    await deleteApp(staleSecondary).catch(() => undefined);
  }
  const secondaryApp = initializeApp(app.options, 'secondary');
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      input.email,
      input.password
    );
    try {
      await sendEmailVerification(credential.user);
      await adminsService.saveStaffPermission({
        uid: credential.user.uid,
        email: input.email,
        displayName: input.displayName,
        role: input.role,
        permissions: input.permissions,
        active: input.active,
      });
    } catch (err) {
      await deleteUser(credential.user).catch(() => undefined);
      throw err;
    }
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code.startsWith('auth/')) {
      throw new Error(mapCreateAccountError(err), { cause: err });
    }
    throw new Error(
      formatFirestoreErrorMessage(err) ?? 'Não foi possível criar o acesso do funcionário.',
      { cause: err }
    );
  } finally {
    await firebaseSignOut(secondaryAuth).catch(() => undefined);
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}

export function AdminStaffPage() {
  const { user, sendAdminPasswordReset } = useAuth();
  const { showToast } = useToast();
  const [staff, setStaff] = useState<AdminRecord[]>([]);
  const [editing, setEditing] = useState<AdminRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const closeEditor = () => {
    setEditing(null);
    setNewPassword('');
  };

  useEffect(() => {
    const unsub = adminsService.subscribeAdmins(setStaff);
    return () => unsub();
  }, []);

  const openNew = () => {
    setIsNew(true);
    setNewPassword('');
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
    setNewPassword('');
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

    setSaving(true);
    try {
      const role = (editing.role === 'admin' ? 'owner' : editing.role) as StaffRole;
      if (isNew) {
        const cleanEmail = editing.email.trim().toLowerCase();
        if (!cleanEmail || !cleanEmail.includes('@')) {
          showToast({ tone: 'error', title: 'Informe um e-mail válido para o novo membro' });
          return;
        }
        if (newPassword.length < 6) {
          showToast({
            tone: 'error',
            title: 'A senha inicial precisa ter ao menos 6 caracteres',
          });
          return;
        }
        await createStaffMember({
          email: cleanEmail,
          password: newPassword,
          displayName: editing.displayName,
          role,
          permissions: editing.permissions,
          active: editing.active,
        });
        showToast({
          tone: 'success',
          title: 'Acesso criado com sucesso',
          description: `Enviamos um e-mail de verificação para ${cleanEmail}. O novo membro precisa verificar o e-mail antes do primeiro login no painel.`,
        });
        closeEditor();
      } else {
        if (!editing.uid.trim()) {
          showToast({ tone: 'error', title: 'Registro sem UID válido' });
          return;
        }
        await adminsService.updateStaffPermission(editing.uid, {
          displayName: editing.displayName,
          role,
          permissions: editing.permissions,
          active: editing.active,
        });
        showToast({ tone: 'success', title: 'Permissões do funcionário salvas' });
        closeEditor();
      }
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
    if (member.uid === user?.uid) {
      showToast({ tone: 'error', title: 'Você não pode remover o seu próprio acesso.' });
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
            <p className="font-semibold">Seu próprio acesso não pode ser removido por aqui.</p>
            <p className="text-[#78716C] dark:text-stone-400">
              Para liberar um novo membro da equipe, cadastre-o com e-mail e senha abaixo. O
              novo membro precisa verificar o e-mail antes do primeiro login no painel.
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
        onClose={closeEditor}
        title={isNew ? 'Novo membro da equipe' : 'Editar permissões'}
        maxWidthClass="max-w-2xl"
      >
        {editing && (
          <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {isNew ? (
                <Input
                  label="Senha inicial"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                />
              ) : (
                <Input
                  label="UID do Firebase Authentication"
                  disabled
                  value={editing.uid}
                  placeholder="Ex.: xY7z9..."
                />
              )}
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

            {isNew && (
              <p className="text-xs text-[#78716C] dark:text-stone-400 leading-relaxed">
                A conta é criada no Firebase Authentication e o e-mail de verificação é enviado
                automaticamente. O acesso só funciona após a verificação.
              </p>
            )}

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
              <Button type="button" variant="outline" onClick={closeEditor}>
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
