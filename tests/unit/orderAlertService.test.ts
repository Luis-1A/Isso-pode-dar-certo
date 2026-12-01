import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORDER_ALERT_AUDIO } from '../../src/config/TOC';
import {
  detectNewReceivedOrderIds,
  orderAlertService,
} from '../../src/services/notifications/orderAlertService';

class MockAudio {
  src: string;
  preload = '';
  loop = false;
  volume = 1;
  muted = false;
  currentTime = 0;
  error: { code: number } | null = null;
  private listeners = new Map<string, Array<() => void>>();

  playImpl: () => Promise<void> = async () => {};
  pauseSpy = vi.fn();

  constructor(src: string) {
    this.src = src;
  }

  addEventListener(event: string, cb: () => void) {
    const list = this.listeners.get(event) ?? [];
    list.push(cb);
    this.listeners.set(event, list);
  }

  emit(event: string) {
    (this.listeners.get(event) ?? []).forEach((fn) => fn());
  }

  async play() {
    return this.playImpl();
  }

  pause() {
    this.pauseSpy();
  }
}

describe('orderAlertService & detecção de novos pedidos', () => {
  let mockAudioInstances: MockAudio[] = [];
  let storageMap = new Map<string, string>();
  let fetchMock: ReturnType<typeof vi.fn>;
  let nextPlayBehavior: (() => Promise<void>) | null = null;

  beforeEach(() => {
    mockAudioInstances = [];
    storageMap = new Map<string, string>();
    nextPlayBehavior = null;
    fetchMock = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'audio/mpeg' }),
    }));

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal(
      'Audio',
      class extends MockAudio {
        constructor(src: string) {
          super(src);
          if (nextPlayBehavior) {
            this.playImpl = nextPlayBehavior;
          }
          mockAudioInstances.push(this);
        }
      }
    );

    orderAlertService.resetForTests();
    orderAlertService.setEnabled(true);
    orderAlertService.setVolume(0.7);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('usa a configuração centralizada de src/config/TOC.ts', () => {
    expect(ORDER_ALERT_AUDIO).toHaveProperty('enabled');
    expect(ORDER_ALERT_AUDIO).toHaveProperty('file');
    expect(ORDER_ALERT_AUDIO).toHaveProperty('volume');
    expect(ORDER_ALERT_AUDIO).toHaveProperty('loop');
  });

  it('1. abertura do painel com pedidos antigos não dispara alarme', async () => {
    const newly = orderAlertService.processOrdersSnapshot(
      [
        { id: 'ord_old_1', status: 'received' },
        { id: 'ord_old_2', status: 'preparing' },
      ],
      true
    );

    await Promise.resolve();
    expect(newly).toEqual([]);
    expect(mockAudioInstances).toHaveLength(0);
  });

  it('2 e 3. chegada de pedido novo toca apenas uma vez mesmo em lote simultâneo', async () => {
    orderAlertService.processOrdersSnapshot([{ id: 'ord_old', status: 'received' }], true);

    const newly = orderAlertService.processOrdersSnapshot(
      [
        { id: 'ord_old', status: 'received' },
        { id: 'ord_new_1', status: 'received' },
        { id: 'ord_new_2', status: 'received' },
      ],
      false
    );

    expect(newly).toEqual(['ord_new_1', 'ord_new_2']);
    await vi.waitFor(() => {
      expect(mockAudioInstances).toHaveLength(1);
      expect(orderAlertService.getState().isPlaying).toBe(true);
    });

    // Segundo disparo enquanto ainda está tocando não cria áudio sobreposto
    await orderAlertService.triggerNewOrderAlert();
    expect(mockAudioInstances).toHaveLength(1);
  });

  it('4 e 5. atualização de status, mesmo pedido ou reconexão com Firebase não repetem alarme', async () => {
    const known = new Set<string>();
    expect(
      detectNewReceivedOrderIds([{ id: 'ord_1', status: 'received' }], known, true)
    ).toEqual([]);

    // Mesmo pedido recebido novamente em atualização ou reconexão
    expect(
      detectNewReceivedOrderIds([{ id: 'ord_1', status: 'received' }], known, false)
    ).toEqual([]);

    // Transições de status não disparam alarme
    expect(
      detectNewReceivedOrderIds(
        [
          { id: 'ord_1', status: 'accepted' },
          { id: 'ord_2', status: 'preparing' },
          { id: 'ord_3', status: 'ready' },
          { id: 'ord_4', status: 'cancelled' },
        ],
        known,
        false
      )
    ).toEqual([]);

    // Reconexão (nova subscrição com isInitialLoad=true) com pedidos antigos não toca
    expect(
      detectNewReceivedOrderIds(
        [
          { id: 'ord_1', status: 'received' },
          { id: 'ord_5', status: 'received' },
        ],
        known,
        true
      )
    ).toEqual([]);
  });

  it('6. som silenciado não reproduz quando um novo pedido chega', async () => {
    orderAlertService.setEnabled(false);
    orderAlertService.processOrdersSnapshot([], true);
    orderAlertService.processOrdersSnapshot([{ id: 'ord_new', status: 'received' }], false);

    await Promise.resolve();
    expect(mockAudioInstances).toHaveLength(0);
    expect(orderAlertService.getState().isPlaying).toBe(false);
  });

  it('7. arquivo inexistente emite aviso no console e continua sem quebrar', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce({
      ok: false,
      headers: new Headers({ 'content-type': 'text/html' }),
    });

    const ok = await orderAlertService.testPlay();
    expect(ok).toBe(false);
    expect(orderAlertService.getState().availability).toBe('missing');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('8. formato incompatível trata erro graciosamente sem quebrar', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    nextPlayBehavior = async () => {
      const err = new Error('Unsupported format');
      err.name = 'NotSupportedError';
      throw err;
    };

    const ok = await orderAlertService.testPlay();
    expect(ok).toBe(false);
    expect(orderAlertService.getState().availability).toBe('unsupported');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('9. bloqueio de reprodução automática informa discretamente sem quebrar', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    nextPlayBehavior = async () => {
      const err = new Error('Autoplay blocked');
      err.name = 'NotAllowedError';
      throw err;
    };

    const ok = await orderAlertService.triggerNewOrderAlert();
    expect(ok).toBe(false);
    const state = orderAlertService.getState();
    expect(state.availability).toBe('blocked');
    expect(state.statusMessage).toContain('Testar áudio');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('10 e 11. interromper áudio e ajustar volume respeitam limites e estado', async () => {
    orderAlertService.setVolume(1.5);
    expect(orderAlertService.getState().volume).toBe(1);

    orderAlertService.setVolume(0.35);
    expect(orderAlertService.getState().volume).toBe(0.35);

    const ok = await orderAlertService.testPlay();
    expect(ok).toBe(true);
    expect(mockAudioInstances[0].volume).toBe(0.35);
    expect(orderAlertService.getState().isPlaying).toBe(true);

    orderAlertService.stop();
    expect(mockAudioInstances[0].pauseSpy).toHaveBeenCalled();
    expect(mockAudioInstances[0].currentTime).toBe(0);
    expect(orderAlertService.getState().isPlaying).toBe(false);
  });
});
