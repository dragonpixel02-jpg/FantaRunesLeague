export function discordIdentity({name, avatar}) {
  const identity = document.createElement('span');
  identity.className = 'discord-identity';
  const picture = document.createElement('span');
  picture.className = 'discord-picture';
  picture.setAttribute('aria-hidden', 'true');
  picture.textContent = Array.from(name.trim())[0]?.toLocaleUpperCase('it') ?? '?';
  if (avatar) {
    const image = document.createElement('img');
    image.src = avatar;
    image.alt = '';
    image.width = 32;
    image.height = 32;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove(), {once:true});
    picture.append(image);
  }
  identity.append(picture, document.createTextNode(name));
  return identity;
}
