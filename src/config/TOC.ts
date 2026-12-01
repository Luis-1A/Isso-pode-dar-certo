/**
 * Configuração central do alarme sonoro de novos pedidos.
 * Substitua `file` pelo nome exato do arquivo colocado em `public/audio/`.
 * Formatos aceitos pelos navegadores: .mp3, .wav, .ogg
 */
export const ORDER_ALERT_AUDIO = {
  enabled: true,
  file: '/audio/alarme.mp3',
  volume: 0.7,
  loop: false,
};
