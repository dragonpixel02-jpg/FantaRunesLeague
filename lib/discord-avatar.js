export const avatarsKey = 'fanta:discord-avatars';

export function discordAvatar(id, hash) {
  if (!/^\d{17,20}$/.test(id ?? '') || !/^(?:a_)?[a-f0-9]{32}$/.test(hash ?? '')) return null;
  return 'https://cdn.discordapp.com/avatars/' + id + '/' + hash + '.webp?size=64';
}
