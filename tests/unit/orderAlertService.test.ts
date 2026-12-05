import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORDER_ALERT_AUDIO } from '../../src/config/TOC';
import {
  countPendingReceivedOrders,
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

describe('orderAlertService — permissão na entrada, loop contínuo e desativação somente após aceitar/recusar', () => {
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
          mockAudioInstances.push(instOrSelf(this));
        }
      }
    );

    orderAlertService.resetForTests();
    orderAlertService.setVolume(0.7);
  });

  function instOrSelf(inst: MockAudio): MockAudio {
    return inst;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('usa /audio/alarme.mp3 com loop contínuo em src/config/TOC.ts', () => {
    expect(ORDER_ALERT_AUDIO.file).toBe('/audio/alarme.mp3');
    expect(ORDER_ALERT_AUDIO.loop).toBe(true);
  });

  it('não toca antes da permissão explícita na entrada da tela de pedidos', async () => {
    orderAlertService.processOrdersSnapshot([{ id: 'ord_1', status: 'received' }], true);
    await Promise.resolve();
    expect(orderAlertService.getState().isPlaying).toBe(false);
    expect(orderAlertService.getState().pendingReceivedCount).toBe(1);

    // Após clicar em "Ativar alarme", inicia em loop imediatamente (síncrono no clique)
    const granted = await orderAlertService.grantSessionPermission();
    expect(granted).toBe(true);
    expect(orderAlertService.getState().sessionPermissionGranted).toBe(true);
    expect(orderAlertService.getState().isPlaying).toBe(true);
    expect(mockAudioInstances[0].loop).toBe(true);
    expect(mockAudioInstances[0].muted).toBe(false);
  });

  it('fica silencioso com 0 pedidos recebidos e dispara loop contínuo quando chega novo pedido', async () => {
    orderAlertService.processOrdersSnapshot([{ id: 'ord_prep', status: 'preparing' }], true);
    await orderAlertService.grantSessionPermission();

    expect(orderAlertService.getState().isPlaying).toBe(false);

    const newly = orderAlertService.processOrdersSnapshot(
      [
        { id: 'ord_prep', status: 'preparing' },
        { id: 'ord_new_1', status: 'received' },
        { id: 'ord_new_2', status: 'received' },
      ],
      false
    );

    expect(newly).toEqual(['ord_new_1', 'ord_new_2']);
    await vi.waitFor(() => {
      expect(orderAlertService.getState().isPlaying).toBe(true);
      expect(orderAlertService.getState().pendingReceivedCount).toBe(2);
    });
  });

  it('impede silenciar ou parar o alarme enquanto houver pedido aguardando aceite ou recusa', async () => {
    orderAlertService.processOrdersSnapshot([{ id: 'ord_1', status: 'received' }], true);
    await orderAlertService.grantSessionPermission();

    expect(orderAlertService.canSilence()).toBe(false);
    expect(orderAlertService.setEnabled(false)).toBe(false);
    expect(orderAlertService.stop()).toBe(false);
    expect(orderAlertService.getState().enabled).toBe(true);
    expect(orderAlertService.getState().isPlaying).toBe(true);

    // Aceitou ou recusou todos os pedidos recebidos -> alarme desliga automaticamente
    orderAlertService.processOrdersSnapshot([{ id: 'ord_1', status: 'accepted' }], false);
    expect(orderAlertService.getState().pendingReceivedCount).toBe(0);
    expect(orderAlertService.getState().isPlaying).toBe(false);
    expect(orderAlertService.canSilence()).toBe(true);
    expect(orderAlertService.setEnabled(false)).toBe(true);
  });

  it('mantém detecção correta sem repetir por status intermediário ou reconexão', () => {
    const known = new Set<string>();
    expect(detectNewReceivedOrderIds([{ id: 'ord_1', status: 'received' }], known, true)).toEqual(
      []
    );
    expect(
      detectNewReceivedOrderIds([{ id: 'ord_1', status: 'received' }], known, false)
    ).toEqual([]);
    expect(
      countPendingReceivedOrders([
        { status: 'received' },
        { status: 'preparing' },
        { status: 'refused' },
      ])
    ).toBe(1);
  });

  it('trata arquivo ausente, formato incompatível e bloqueio de reprodução sem quebrar', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    fetchMock.mockResolvedValueOnce({
      ok: false,
      headers: new Headers({ 'content-type': 'text/html' }),
    });
    expect(await orderAlertService.testPlay()).toBe(false);
    expect(orderAlertService.getState().availability).toBe('missing');

    orderAlertService.resetForTests();
    nextPlayBehavior = async () => {
      const err = new Error('Autoplay blocked');
      err.name = 'NotAllowedError';
      throw err;
    };
    expect(await orderAlertService.testPlay()).toBe(false);
    expect(orderAlertService.getState().availability).toBe('blocked');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('ajusta volume e interrompe teste manual com stop(true)', async () => {
    orderAlertService.setVolume(0.4);
    expect(orderAlertService.getState().volume).toBe(0.4);

    expect(await orderAlertService.testPlay()).toBe(true);
    expect(mockAudioInstances[0].volume).toBe(0.4);
    expect(mockAudioInstances[0].loop).toBe(false);
    expect(orderAlertService.getState().isPlaying).toBe(true);

    expect(orderAlertService.stop(true)).toBe(true);
    expect(orderAlertService.getState().isPlaying).toBe(false);
  });
});
