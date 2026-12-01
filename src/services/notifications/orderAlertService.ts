import { ORDER_ALERT_AUDIO } from '../../config/TOC';
import type { Order } from '../../types/domain';

export type OrderAlertAvailability =
  | 'idle'
  | 'ready'
  | 'missing'
  | 'unsupported'
  | 'blocked';

export interface OrderAlertState {
  enabled: boolean;
  volume: number;
  isPlaying: boolean;
  availability: OrderAlertAvailability;
  statusMessage: string | null;
}

const STORAGE_KEY = 'pizza_suas_order_alert_prefs_v1';

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0.7;
  return Math.min(1, Math.max(0, Number(value.toFixed(2))));
}

function loadPreferences(): { enabled: boolean; volume: number } {
  const defaults = {
    enabled: Boolean(ORDER_ALERT_AUDIO.enabled),
    volume: clampVolume(ORDER_ALERT_AUDIO.volume),
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as { enabled?: unknown; volume?: unknown };
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : defaults.enabled,
      volume: typeof parsed.volume === 'number' ? clampVolume(parsed.volume) : defaults.volume,
    };
  } catch {
    return defaults;
  }
}

function savePreferences(prefs: { enabled: boolean; volume: number }): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignora falhas de armazenamento local (modo privado / cota)
  }
}

/**
 * Detecta apenas pedidos genuinamente novos com status `received`.
 * - Na primeira carga (`isInitialLoad = true`), apenas registra os IDs conhecidos sem disparar alarme.
 * - Em atualizações subsequentes ou reconexões, ignora IDs já vistos e pedidos em outros status.
 */
export function detectNewReceivedOrderIds(
  orders: ReadonlyArray<Pick<Order, 'id' | 'status'>>,
  knownIds: Set<string>,
  isInitialLoad: boolean
): string[] {
  const newlyReceived: string[] = [];

  for (const order of orders) {
    if (order.status === 'received') {
      if (!knownIds.has(order.id)) {
        knownIds.add(order.id);
        if (!isInitialLoad) {
          newlyReceived.push(order.id);
        }
      }
    } else {
      // Mantém rastreado para evitar disparo duplicado caso haja oscilação em cache local
      knownIds.add(order.id);
    }
  }

  return newlyReceived;
}

class OrderAlertService {
  private state: OrderAlertState;
  private listeners = new Set<(state: OrderAlertState) => void>();
  private audio: HTMLAudioElement | null = null;
  private knownOrderIds = new Set<string>();
  private checkedFile = false;
  private fileExists = true;
  private unlockAttached = false;

  constructor() {
    const prefs = loadPreferences();
    this.state = {
      enabled: prefs.enabled,
      volume: prefs.volume,
      isPlaying: false,
      availability: 'idle',
      statusMessage: null,
    };
  }

  getState(): OrderAlertState {
    return { ...this.state };
  }

  subscribe(listener: (state: OrderAlertState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private setState(patch: Partial<OrderAlertState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }

    if (!this.audio) {
      const el = new Audio(ORDER_ALERT_AUDIO.file);
      el.preload = 'auto';
      el.loop = Boolean(ORDER_ALERT_AUDIO.loop);
      el.volume = this.state.volume;

      el.addEventListener('ended', () => {
        this.setState({ isPlaying: false });
      });

      el.addEventListener('pause', () => {
        if (this.state.isPlaying) {
          this.setState({ isPlaying: false });
        }
      });

      el.addEventListener('error', () => {
        const mediaError = el.error;
        this.fileExists = false;
        this.setState({
          isPlaying: false,
          availability:
            mediaError?.code === 4 ? 'unsupported' : 'missing',
          statusMessage:
            mediaError?.code === 4
              ? `Arquivo de áudio não encontrado ou formato incompatível (${ORDER_ALERT_AUDIO.file}).`
              : `Não foi possível carregar o áudio (${ORDER_ALERT_AUDIO.file}).`,
        });
        console.warn(
          `[OrderAlertService] Áudio de alerta indisponível em "${ORDER_ALERT_AUDIO.file}". Adicione o arquivo em public/audio/ e confira o nome em src/config/TOC.ts.`
        );
      });

      this.audio = el;
    } else {
      this.audio.volume = this.state.volume;
      this.audio.loop = Boolean(ORDER_ALERT_AUDIO.loop);
    }

    return this.audio;
  }

  async verifyAudioFile(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (this.checkedFile) return this.fileExists;

    this.checkedFile = true;
    try {
      const res = await fetch(ORDER_ALERT_AUDIO.file, { method: 'HEAD' });
      const contentType = res.headers.get('content-type') ?? '';
      // Em SPA fallback (Vite/Vercel), um 404 de asset pode retornar text/html
      if (!res.ok || contentType.includes('text/html')) {
        this.fileExists = false;
        this.setState({
          availability: 'missing',
          statusMessage: `Arquivo ${ORDER_ALERT_AUDIO.file} não encontrado em public/audio/.`,
        });
        console.warn(
          `[OrderAlertService] Arquivo de áudio não encontrado: "${ORDER_ALERT_AUDIO.file}". Coloque um MP3/WAV/OGG em public/audio/ e atualize src/config/TOC.ts.`
        );
        return false;
      }

      this.fileExists = true;
      if (this.state.availability === 'idle' || this.state.availability === 'missing') {
        this.setState({ availability: 'ready', statusMessage: null });
      }
      return true;
    } catch (err) {
      console.warn('[OrderAlertService] Falha ao verificar arquivo de áudio:', err);
      return this.fileExists;
    }
  }

  attachUnlockListeners(): () => void {
    if (typeof window === 'undefined' || this.unlockAttached) {
      return () => {};
    }

    this.unlockAttached = true;
    const handleFirstInteraction = () => {
      void this.unlockFromInteraction();
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      this.unlockAttached = false;
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      this.unlockAttached = false;
    };
  }

  async unlockFromInteraction(): Promise<void> {
    const exists = await this.verifyAudioFile();
    if (!exists) return;

    const el = this.ensureAudioElement();
    if (!el) return;

    try {
      const prevMuted = el.muted;
      el.muted = true;
      await el.play();
      el.pause();
      el.currentTime = 0;
      el.muted = prevMuted;
      this.setState({ availability: 'ready', statusMessage: null });
    } catch (err) {
      this.handlePlayError(err, true);
    }
  }

  setEnabled(enabled: boolean): void {
    savePreferences({ enabled, volume: this.state.volume });
    if (!enabled) {
      this.stop();
    }
    this.setState({ enabled });
  }

  setVolume(volume: number): void {
    const clamped = clampVolume(volume);
    savePreferences({ enabled: this.state.enabled, volume: clamped });
    if (this.audio) {
      this.audio.volume = clamped;
    }
    this.setState({ volume: clamped });
  }

  stop(): void {
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    if (this.state.isPlaying) {
      this.setState({ isPlaying: false });
    }
  }

  private handlePlayError(err: unknown, silentUnlock = false): void {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      this.setState({
        isPlaying: false,
        availability: 'blocked',
        statusMessage: 'Clique no painel ou em "Testar áudio" para liberar o alarme no navegador.',
      });
      if (!silentUnlock) {
        console.warn('[OrderAlertService] Reprodução automática bloqueada pelo navegador.');
      }
      return;
    }

    if (name === 'NotSupportedError' || !this.fileExists) {
      this.fileExists = false;
      this.setState({
        isPlaying: false,
        availability: 'unsupported',
        statusMessage: `Arquivo de áudio incompatível ou ausente (${ORDER_ALERT_AUDIO.file}).`,
      });
      console.warn(
        `[OrderAlertService] Formato incompatível ou arquivo ausente em "${ORDER_ALERT_AUDIO.file}".`
      );
      return;
    }

    this.setState({ isPlaying: false });
    console.warn('[OrderAlertService] Erro ao reproduzir alarme:', err);
  }

  private async playInternal(allowRestart: boolean): Promise<boolean> {
    const exists = await this.verifyAudioFile();
    if (!exists) return false;

    const el = this.ensureAudioElement();
    if (!el) return false;

    if (this.state.isPlaying && !allowRestart) {
      // Evita sobreposição caso múltiplos pedidos cheguem simultaneamente
      return true;
    }

    try {
      el.pause();
      el.currentTime = 0;
      el.volume = this.state.volume;
      el.loop = Boolean(ORDER_ALERT_AUDIO.loop);
      await el.play();
      this.setState({ isPlaying: true, availability: 'ready', statusMessage: null });
      return true;
    } catch (err) {
      this.handlePlayError(err, false);
      return false;
    }
  }

  /**
   * Dispara o alarme somente se o som estiver ativado e não houver outro toque em andamento.
   */
  async triggerNewOrderAlert(): Promise<boolean> {
    if (!this.state.enabled) return false;
    return this.playInternal(false);
  }

  /**
   * Teste manual acionado pelo administrador (não cria pedido fictício).
   */
  async testPlay(): Promise<boolean> {
    return this.playInternal(true);
  }

  /**
   * Avalia um snapshot de pedidos ativos e toca o alarme somente para novos pedidos `received`.
   */
  processOrdersSnapshot(
    orders: ReadonlyArray<Pick<Order, 'id' | 'status'>>,
    isInitialSnapshot: boolean
  ): string[] {
    const newlyReceived = detectNewReceivedOrderIds(
      orders,
      this.knownOrderIds,
      isInitialSnapshot
    );
    if (newlyReceived.length > 0 && this.state.enabled) {
      void this.triggerNewOrderAlert();
    }
    return newlyReceived;
  }

  /**
   * Reinicia apenas o estado em memória (útil para testes unitários).
   */
  resetForTests(): void {
    this.stop();
    this.knownOrderIds.clear();
    this.checkedFile = false;
    this.fileExists = true;
    this.audio = null;
    const prefs = loadPreferences();
    this.state = {
      enabled: prefs.enabled,
      volume: prefs.volume,
      isPlaying: false,
      availability: 'idle',
      statusMessage: null,
    };
    this.emit();
  }
}

export const orderAlertService = new OrderAlertService();
