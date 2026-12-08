import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type {
  AuditLog,
  SiteDraftRecord,
  SiteVersionRecord,
  StoreSettings,
} from '../../types/domain';
import { businessConfig } from '../../config/business';
import { createId } from '../../utils/formatters';
import {
  buildSettingsDiffSummary,
  normalizeHomePageConfig,
  normalizeStoreSettings,
  validateSiteCustomizationForPublish,
} from '../../schemas/siteCustomization';

export interface AdminActor {
  uid: string;
  email: string;
}

export interface ServerValidationResponse {
  valid: boolean;
  sanitizedSettings?: StoreSettings;
  error?: string;
  errors?: Array<{ field: string; message: string }>;
}

export function toFirestoreSettingsPayload(input: StoreSettings): Record<string, unknown> {
  const s = normalizeStoreSettings(input, businessConfig);
  const home = normalizeHomePageConfig(s.homePage);

  const payload: Record<string, unknown> = {
    storeName: s.storeName,
    tagline: s.tagline,
    phone: s.phone,
    whatsapp: s.whatsapp,
    whatsappProvider: s.whatsappProvider ?? 'meta',
    address: s.address,
    locationNote: s.locationNote ?? '',
    contactEmail: s.contactEmail ?? '',
    instagramHandle: s.instagramHandle ?? '',
    logoUrl: s.logoUrl ?? '/images/pizzaSuasIcon.svg',
    faviconUrl: s.faviconUrl ?? '/images/pizzaSuasIcon.svg',
    heroImageUrl: s.heroImageUrl ?? '',
    storyImageUrl: s.storyImageUrl ?? '',
    pixKey: s.pixKey ?? '',
    isDemoData: Boolean(s.isDemoData),
    minOrderValue: Number(s.minOrderValue),
    deliveryFee: Number(s.deliveryFee),
    estimatedMinutes: Math.round(Number(s.estimatedMinutes)),
    isOpenOverride: s.isOpenOverride,
    acceptPickup: Boolean(s.acceptPickup),
    acceptDelivery: Boolean(s.acceptDelivery),
    pickupInstructions: s.pickupInstructions ?? '',
    serviceMessage: s.serviceMessage ?? '',
    operatingNotice: s.operatingNotice ?? '',
    paymentMethods: s.paymentMethods,
    deliveryZones: s.deliveryZones,
    openingHours: s.openingHours,
    primaryColor: s.primaryColor,
    secondaryColor: s.secondaryColor,
    themeId: s.themeId ?? 'forno_classico',
    cardStyle: s.cardStyle ?? 'vertical',
    heroLayout: s.heroLayout ?? 'split',
    homePage: home,
    featureFlags: s.featureFlags,
    schedulingConfig: s.schedulingConfig,
    printingConfig: s.printingConfig,
    inventoryConfig: s.inventoryConfig,
    publishedVersion: Math.max(1, Math.floor(Number(s.publishedVersion ?? 1))),
  };

  if (typeof s.publishedAt === 'string' && s.publishedAt.trim().length > 0) {
    payload.publishedAt = s.publishedAt.trim().slice(0, 64);
  }

  return payload;
}

function formatFirestoreDate(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return '';
}

export const settingsService = {
  subscribePublicSettings(onData: (settings: StoreSettings) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'storeSettings', 'public'),
      (snap) => {
        if (!snap.exists()) {
          onData(normalizeStoreSettings(businessConfig, businessConfig));
          return;
        }
        onData(normalizeStoreSettings(snap.data() as Partial<StoreSettings>, businessConfig));
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'storeSettings/public')
    );
  },

  subscribeDraft(onData: (draft: SiteDraftRecord | null) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'siteDrafts', 'main'),
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        onData({
          id: snap.id,
          status: data.status === 'published' ? 'published' : 'draft',
          baseVersion: Math.max(1, Number(data.baseVersion ?? 1)),
          settings: normalizeStoreSettings(
            (data.settings as Partial<StoreSettings>) ?? {},
            businessConfig
          ),
          changeNote: typeof data.changeNote === 'string' ? data.changeNote : undefined,
          updatedByUid: String(data.updatedByUid ?? ''),
          updatedByEmail: String(data.updatedByEmail ?? ''),
          updatedAt: formatFirestoreDate(data.updatedAt),
        });
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'siteDrafts/main')
    );
  },

  subscribeVersions(onData: (versions: SiteVersionRecord[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'siteVersions'),
      orderBy('versionNumber', 'desc'),
      limit(30)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: SiteVersionRecord[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            versionNumber: Number(data.versionNumber ?? 1),
            label: String(data.label ?? 'Publicação'),
            publishedByUid: String(data.publishedByUid ?? ''),
            publishedByEmail: String(data.publishedByEmail ?? ''),
            restoredFromVersionId:
              typeof data.restoredFromVersionId === 'string'
                ? data.restoredFromVersionId
                : undefined,
            snapshot: normalizeStoreSettings(
              (data.snapshot as Partial<StoreSettings>) ?? {},
              businessConfig
            ),
            publishedAt: formatFirestoreDate(data.publishedAt),
          };
        });
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'siteVersions')
    );
  },

  subscribeAuditLogs(onData: (logs: AuditLog[]) => void): Unsubscribe {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        const items: AuditLog[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            actorUid: String(data.actorUid ?? ''),
            actorEmail: typeof data.actorEmail === 'string' ? data.actorEmail : undefined,
            action: String(data.action ?? ''),
            targetType: String(data.targetType ?? ''),
            targetId: String(data.targetId ?? ''),
            summary: String(data.summary ?? ''),
            previousValue:
              typeof data.previousValue === 'string' ? data.previousValue : undefined,
            newValue: typeof data.newValue === 'string' ? data.newValue : undefined,
            outcome:
              data.outcome === 'rejected' || data.outcome === 'error'
                ? data.outcome
                : data.outcome === 'success'
                  ? 'success'
                  : undefined,
            createdAt: formatFirestoreDate(data.createdAt),
          };
        });
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'auditLogs')
    );
  },

  async validateDraftOnServer(settings: StoreSettings): Promise<ServerValidationResponse> {
    const user = auth.currentUser;
    if (!user) {
      return { valid: false, error: 'Sessão administrativa não encontrada.' };
    }
    const idToken = await user.getIdToken();
    const res = await fetch('/api/site/validate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ settings: toFirestoreSettingsPayload(settings) }),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'O servidor de validação retornou uma resposta inesperada. Tente novamente.'
      );
    }

    const data = (await res.json()) as ServerValidationResponse;
    if (!res.ok || !data.valid) {
      return {
        valid: false,
        error: data.error ?? 'Configurações rejeitadas na validação do servidor.',
        errors: data.errors,
      };
    }

    return data;
  },

  async saveDraft(
    settings: StoreSettings,
    actor: AdminActor,
    changeNote?: string
  ): Promise<StoreSettings> {
    const validation = validateSiteCustomizationForPublish(settings, businessConfig);
    if (!validation.valid || !validation.sanitized) {
      throw new Error(validation.errors[0]?.message ?? 'Corrija os campos antes de salvar o rascunho.');
    }

    const sanitizedPayload = toFirestoreSettingsPayload(validation.sanitized);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'siteDrafts', 'main'), {
        status: 'draft',
        baseVersion: Math.max(1, Number(validation.sanitized.publishedVersion ?? 1)),
        settings: sanitizedPayload,
        ...(changeNote?.trim() ? { changeNote: changeNote.trim().slice(0, 200) } : {}),
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'auditLogs', createId('log')), {
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'site.draft.save',
        targetType: 'siteDrafts',
        targetId: 'main',
        summary: `Rascunho salvo (${validation.sanitized.storeName})`,
        outcome: 'success',
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      return validation.sanitized;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'siteDrafts/main');
    }
  },

  async discardDraft(liveSettings: StoreSettings, actor: AdminActor): Promise<void> {
    const cleanLive = normalizeStoreSettings(liveSettings, businessConfig);
    const livePayload = toFirestoreSettingsPayload(cleanLive);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'siteDrafts', 'main'), {
        status: 'published',
        baseVersion: Math.max(1, Number(cleanLive.publishedVersion ?? 1)),
        settings: livePayload,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'auditLogs', createId('log')), {
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'site.draft.discard',
        targetType: 'siteDrafts',
        targetId: 'main',
        summary: 'Alterações do rascunho descartadas; rascunho realinhado à versão publicada',
        outcome: 'success',
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'siteDrafts/main');
    }
  },

  async publishSiteCustomization(params: {
    settings: StoreSettings;
    expectedBaseVersion: number;
    actor: AdminActor;
    label?: string;
    restoredFromVersionId?: string;
  }): Promise<{ versionNumber: number; publishedSettings: StoreSettings }> {
    const serverCheck = await this.validateDraftOnServer(params.settings);
    if (!serverCheck.valid || !serverCheck.sanitizedSettings) {
      throw new Error(serverCheck.error ?? 'Falha na validação antes de publicar.');
    }

    const candidate = normalizeStoreSettings(serverCheck.sanitizedSettings, businessConfig);
    const settingsRef = doc(db, 'storeSettings', 'public');
    const draftRef = doc(db, 'siteDrafts', 'main');

    try {
      const result = await runTransaction(db, async (tx) => {
        const currentSnap = await tx.get(settingsRef);
        const existingNormalized = currentSnap.exists()
          ? normalizeStoreSettings(currentSnap.data() as Partial<StoreSettings>, businessConfig)
          : normalizeStoreSettings(businessConfig, businessConfig);

        const currentVersion = existingNormalized.publishedVersion ?? 1;
        if (currentSnap.exists() && currentVersion !== params.expectedBaseVersion) {
          throw new Error(
            `Conflito de versão: o site já está na versão v${currentVersion}. Recarregue as alterações atuais antes de publicar.`
          );
        }

        const nextVersion = currentSnap.exists() ? currentVersion + 1 : 1;
        const publishedAtIso = new Date().toISOString();
        const nextSettings: StoreSettings = {
          ...candidate,
          publishedVersion: nextVersion,
          publishedAt: publishedAtIso,
        };
        const firestoreSettings = toFirestoreSettingsPayload(nextSettings);
        const diff = buildSettingsDiffSummary(existingNormalized, nextSettings);

        const versionId = `ver_${nextVersion}_${Date.now().toString(36)}`;
        const versionRef = doc(db, 'siteVersions', versionId);
        const auditRef = doc(db, 'auditLogs', createId('log'));
        const actionLabel =
          params.label?.trim().slice(0, 120) ||
          (params.restoredFromVersionId
            ? `Restauração para versão v${nextVersion}`
            : `Publicação v${nextVersion}`);

        tx.set(settingsRef, {
          ...firestoreSettings,
          updatedAt: serverTimestamp(),
        });

        tx.set(versionRef, {
          versionNumber: nextVersion,
          label: actionLabel,
          publishedByUid: params.actor.uid,
          publishedByEmail: params.actor.email,
          ...(params.restoredFromVersionId
            ? { restoredFromVersionId: params.restoredFromVersionId }
            : {}),
          snapshot: firestoreSettings,
          publishedAt: serverTimestamp(),
        });

        tx.set(draftRef, {
          status: 'published',
          baseVersion: nextVersion,
          settings: firestoreSettings,
          updatedByUid: params.actor.uid,
          updatedByEmail: params.actor.email,
          updatedAt: serverTimestamp(),
        });

        tx.set(auditRef, {
          actorUid: params.actor.uid,
          actorEmail: params.actor.email,
          action: params.restoredFromVersionId ? 'site.version.restore' : 'site.publish',
          targetType: 'storeSettings',
          targetId: 'public',
          summary: `${actionLabel}: ${diff.changedLabels.join(', ')}`.slice(0, 300),
          previousValue: diff.previousSummary,
          newValue: diff.newSummary,
          outcome: 'success',
          createdAt: serverTimestamp(),
        });

        return { versionNumber: nextVersion, publishedSettings: nextSettings };
      });

      return result;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Conflito de versão:')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, 'storeSettings/public');
    }
  },

  async restoreVersion(
    version: SiteVersionRecord,
    expectedBaseVersion: number,
    actor: AdminActor
  ): Promise<{ versionNumber: number; publishedSettings: StoreSettings }> {
    return this.publishSiteCustomization({
      settings: version.snapshot,
      expectedBaseVersion,
      actor,
      label: `Restaurada da v${version.versionNumber}`,
      restoredFromVersionId: version.id,
    });
  },

  async saveStoreSettings(settings: StoreSettings, actorUid: string): Promise<void> {
    const actorEmail = auth.currentUser?.email ?? 'admin@pizzasuas';
    const expectedBaseVersion = Math.max(1, Number(settings.publishedVersion ?? 1));
    await this.publishSiteCustomization({
      settings,
      expectedBaseVersion,
      actor: { uid: actorUid, email: actorEmail },
      label: `Atualização rápida (${settings.storeName.trim().slice(0, 40)})`,
    });
  },
};
