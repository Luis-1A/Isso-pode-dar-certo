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
  sessionPermissionGranted: boolean;
  pendingReceivedCount: number;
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
    // Ignora falhas de armazenamento local
  }
}

/**
 * Conta quantos pedidos estão atualmente aguardando aceite/recusa (`status === 'received'`).
 */
export function countPendingReceivedOrders(
  orders: ReadonlyArray<Pick<Order, 'status'>>
): number {
  let count = 0;
  for (const order of orders) {
    if (order.status === 'received') {
      count += 1;
    }
  }
  return count;
}

/**
 * Detecta IDs recém-chegados com status `received`.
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
  private shouldKeepPlayingLoop = false;

  constructor() {
    const prefs = loadPreferences();
    this.state = {
      enabled: prefs.enabled,
      sessionPermissionGranted: false,
      pendingReceivedCount: 0,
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
      el.loop = true;
      el.volume = this.state.volume;

      el.addEventListener('ended', () => {
        if (this.state.pendingReceivedCount > 0 && this.state.sessionPermissionGranted) {
          el.currentTime = 0;
          el.muted = false;
          void el.play().catch((err) => this.handlePlayError(err, false));
          return;
        }
        this.setState({ isPlaying: false });
      });

      el.addEventListener('pause', () => {
        if (!this.shouldKeepPlayingLoop && this.state.isPlaying) {
          this.setState({ isPlaying: false });
        }
      });

      el.addEventListener('error', () => {
        const mediaError = el.error;
        this.fileExists = false;
        this.shouldKeepPlayingLoop = false;
        this.setState({
          isPlaying: false,
          availability: mediaError?.code === 4 ? 'unsupported' : 'missing',
          statusMessage:
            mediaError?.code === 4
              ? `Arquivo de áudio não encontrado ou formato incompatível (${ORDER_ALERT_AUDIO.file}).`
              : `Não foi possível carregar o áudio (${ORDER_ALERT_AUDIO.file}).`,
        });
        console.warn(
          `[OrderAlertService] Áudio de alerta indisponível em "${ORDER_ALERT_AUDIO.file}".`
        );
      });

      this.audio = el;
    } else {
      this.audio.volume = this.state.volume;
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
      if (!res.ok || contentType.includes('text/html')) {
        this.fileExists = false;
        this.setState({
          availability: 'missing',
          statusMessage: `Arquivo ${ORDER_ALERT_AUDIO.file} não encontrado em public/audio/.`,
        });
        console.warn(
          `[OrderAlertService] Arquivo de áudio não encontrado: "${ORDER_ALERT_AUDIO.file}".`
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

  /**
   * Concede permissão explícita na entrada da Central de Pedidos.
   * IMPORTANTE: chama `el.play()` SINCRONAMENTE dentro do clique do usuário
   * (sem `await` antes) para desbloquear reprodução automática no Chrome Android/iOS.
   */
  async grantSessionPermission(): Promise<boolean> {
    this.setState({ sessionPermissionGranted: true, enabled: true });
    savePreferences({ enabled: true, volume: this.state.volume });

    // Verificação em segundo plano para diagnóstico sem quebrar o gesto do usuário
    void this.verifyAudioFile();

    if (!this.fileExists) return false;

    const el = this.ensureAudioElement();
    if (!el) return false;

    const shouldRingNow = this.state.pendingReceivedCount > 0;
    this.shouldKeepPlayingLoop = shouldRingNow;

    try {
      el.volume = this.state.volume;
      el.loop = true;
      el.currentTime = 0;
      el.muted = !shouldRingNow;

      await el.play();

      // Verifica novamente após o await caso um pedido tenha chegado durante o play()
      if (this.state.pendingReceivedCount > 0 || shouldRingNow) {
        this.shouldKeepPlayingLoop = true;
        el.muted = false;
        this.setState({ isPlaying: true, availability: 'ready', statusMessage: null });
      } else {
        el.pause();
        el.currentTime = 0;
        el.muted = false;
        this.setState({ isPlaying: false, availability: 'ready', statusMessage: null });
      }
      return true;
    } catch (err) {
      this.shouldKeepPlayingLoop = false;
      el.muted = false;
      this.handlePlayError(err, !shouldRingNow);
      return false;
    }
  }

  /**
   * Reinicia a permissão de sessão ao entrar ou sair da Central de Pedidos,
   * preservando o elemento HTMLAudioElement para manter confiabilidade.
   */
  resetSessionPermission(): void {
    this.shouldKeepPlayingLoop = false;
    this.stopAudioElement();
    this.setState({
      sessionPermissionGranted: false,
      isPlaying: false,
    });
  }

  canSilence(): boolean {
    return this.state.pendingReceivedCount === 0;
  }

  /**
   * Desativar som só é permitido quando não há pedido `received` aguardando aceite ou recusa.
   */
  setEnabled(enabled: boolean): boolean {
    if (!enabled && this.state.pendingReceivedCount > 0) {
      return false;
    }
    savePreferences({ enabled, volume: this.state.volume });
    if (!enabled) {
      this.shouldKeepPlayingLoop = false;
      this.stopAudioElement();
    }
    this.setState({ enabled, isPlaying: enabled ? this.state.isPlaying : false });
    if (enabled && this.state.pendingReceivedCount > 0 && this.state.sessionPermissionGranted) {
      void this.playLoop();
    }
    return true;
  }

  setVolume(volume: number): void {
    const clamped = clampVolume(volume);
    savePreferences({ enabled: this.state.enabled, volume: clamped });
    if (this.audio) {
      this.audio.volume = clamped;
    }
    this.setState({ volume: clamped });
  }

  /**
   * Interrompe o som somente se não houver pedidos aguardando aceite/recusa (ou em teste manual).
   */
  stop(forceForTest = false): boolean {
    if (!forceForTest && this.state.pendingReceivedCount > 0) {
      return false;
    }
    this.shouldKeepPlayingLoop = false;
    this.stopAudioElement();
    return true;
  }

  private stopAudioElement(): void {
    this.shouldKeepPlayingLoop = false;
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
        this.audio.muted = false;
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
    if (name === 'AbortError') {
      return;
    }
    if (name === 'NotAllowedError') {
      this.setState({
        isPlaying: false,
        availability: 'blocked',
        statusMessage: 'Clique em "Ativar alarme" para liberar o som no navegador.',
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

  private async playLoop(): Promise<boolean> {
    if (!this.fileExists) return false;

    const el = this.ensureAudioElement();
    if (!el) return false;

    if (this.state.isPlaying) {
      el.muted = false;
      el.volume = this.state.volume;
      return true;
    }

    this.shouldKeepPlayingLoop = true;
    try {
      el.muted = false;
      el.volume = this.state.volume;
      el.loop = true;
      el.currentTime = 0;
      await el.play();
      this.setState({ isPlaying: true, availability: 'ready', statusMessage: null });
      return true;
    } catch (err) {
      this.shouldKeepPlayingLoop = false;
      this.handlePlayError(err, false);
      return false;
    }
  }

  /**
   * Teste manual acionado em Configurações (chama el.play() sincronamente no clique).
   */
  async testPlay(): Promise<boolean> {
    const verifyPromise = this.verifyAudioFile();
    if (!this.fileExists) return false;

    const el = this.ensureAudioElement();
    if (!el) return false;

    this.shouldKeepPlayingLoop = false;
    try {
      el.pause();
      el.currentTime = 0;
      el.muted = false;
      el.volume = this.state.volume;
      el.loop = false;
      await el.play();
      const exists = await verifyPromise;
      if (!exists) {
        this.stopAudioElement();
        return false;
      }
      this.setState({ isPlaying: true, availability: 'ready', statusMessage: null });
      return true;
    } catch (err) {
      this.handlePlayError(err, false);
      return false;
    }
  }

  /**
   * Atualiza a contagem de pedidos `received` pendentes:
   * - Enquanto houver ao menos 1 pedido `received` e a permissão da tela de pedidos tiver sido concedida,
   *   o alarme permanece tocando em loop contínuo.
   * - Só para automaticamente quando todos os pedidos `received` forem aceitos ou recusados.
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
    const pendingReceivedCount = countPendingReceivedOrders(orders);

    if (pendingReceivedCount !== this.state.pendingReceivedCount) {
      this.setState({ pendingReceivedCount });
    }

    if (pendingReceivedCount === 0) {
      this.stopAudioElement();
    } else if (this.state.sessionPermissionGranted && this.state.enabled) {
      void this.playLoop();
    }

    return newlyReceived;
  }

  /**
   * Reinicia apenas o estado em memória (útil para testes unitários).
   */
  resetForTests(): void {
    this.shouldKeepPlayingLoop = false;
    this.stopAudioElement();
    this.knownOrderIds.clear();
    this.checkedFile = false;
    this.fileExists = true;
    this.audio = null;
    const prefs = loadPreferences();
    this.state = {
      enabled: prefs.enabled,
      sessionPermissionGranted: false,
      pendingReceivedCount: 0,
      volume: prefs.volume,
      isPlaying: false,
      availability: 'idle',
      statusMessage: null,
    };
    this.emit();
  }
}

export const orderAlertService = new OrderAlertService();
