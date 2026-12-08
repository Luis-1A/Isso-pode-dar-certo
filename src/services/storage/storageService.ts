import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { app, auth } from '../firebase/client';
import { adminsService } from '../admins/adminsService';
import { normalizeStaffRole } from '../../utils/rbac';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export type UploadFolder = 'site-assets' | 'products';

function sanitizeFileName(originalName: string): string {
  const cleaned = originalName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'imagem.png';
}

export const storageService = {
  validateImageFile(file: File): string | null {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return 'Formato não permitido. Envie apenas imagens PNG, JPG ou WebP.';
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return 'A imagem deve ter no máximo 2 MB.';
    }
    return null;
  },

  async uploadAdminImage(file: File, folder: UploadFolder): Promise<string> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      throw new Error('Apenas o proprietário autenticado pode enviar imagens.');
    }

    // A autorização vem sempre do documento admins/{uid} no Firestore
    // (role owner + active). Nenhum e-mail é tratado de forma especial no código.
    const adminRecord = await adminsService.getAdminRecord(user.uid);
    if (!adminRecord || !adminRecord.active || normalizeStaffRole(adminRecord.role) !== 'owner') {
      throw new Error('Apenas o proprietário autenticado pode enviar imagens.');
    }

    const validationError = this.validateImageFile(file);
    if (validationError) {
      throw new Error(validationError);
    }

    const safeName = `${Date.now()}-${sanitizeFileName(file.name)}`;
    const storagePath = `${folder}/${safeName}`;

    try {
      const storage = getStorage(app);
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, file, {
        contentType: file.type,
        cacheControl: 'public,max-age=86400',
      });
      return await getDownloadURL(storageRef);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code.includes('unauthorized') || code.includes('permission')) {
        throw new Error(
          'Upload bloqueado pelas regras do Storage. Verifique as permissões do Firebase Storage ou utilize uma imagem da galeria/URL HTTPS.',
          { cause: err }
        );
      }
      throw new Error(
        'Não foi possível enviar o arquivo para o Firebase Storage agora. Você pode escolher uma imagem da galeria ou colar uma URL HTTPS válida.',
        { cause: err }
      );
    }
  },
};
