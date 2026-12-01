import { doc, onSnapshot, serverTimestamp, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { StoreSettings } from '../../types/domain';
import { businessConfig } from '../../config/business';
import { createId } from '../../utils/formatters';

export const settingsService = {
  subscribePublicSettings(onData: (settings: StoreSettings) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'storeSettings', 'public'),
      (snap) => {
        if (!snap.exists()) {
          onData(businessConfig);
          return;
        }
        onData({ ...businessConfig, ...(snap.data() as Partial<StoreSettings>) });
      },
      (error) => handleFirestoreError(error, OperationType.GET, 'storeSettings/public')
    );
  },

  async saveStoreSettings(settings: StoreSettings, actorUid: string): Promise<void> {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'storeSettings', 'public'), {
        storeName: settings.storeName.trim().slice(0, 100),
        tagline: (settings.tagline || '').trim().slice(0, 200),
        phone: (settings.phone || '').trim().slice(0, 40),
        whatsapp: (settings.whatsapp || '').trim().slice(0, 40),
        address: (settings.address || '').trim().slice(0, 240),
        ...(settings.logoUrl?.trim() ? { logoUrl: settings.logoUrl.trim().slice(0, 500) } : {}),
        ...(settings.pixKey?.trim() ? { pixKey: settings.pixKey.trim().slice(0, 160) } : {}),
        isDemoData: Boolean(settings.isDemoData),
        minOrderValue: Number(settings.minOrderValue),
        deliveryFee: Number(settings.deliveryFee),
        estimatedMinutes: Number(settings.estimatedMinutes),
        isOpenOverride: settings.isOpenOverride,
        acceptPickup: settings.acceptPickup,
        acceptDelivery: settings.acceptDelivery,
        paymentMethods: settings.paymentMethods,
        deliveryZones: settings.deliveryZones,
        openingHours: settings.openingHours,
        primaryColor: settings.primaryColor,
        secondaryColor: settings.secondaryColor,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'auditLogs', createId('log')), {
        actorUid,
        action: 'settings.update',
        targetType: 'storeSettings',
        targetId: 'public',
        summary: `Configurações comerciais atualizadas (${settings.storeName})`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storeSettings/public');
    }
  },
};
