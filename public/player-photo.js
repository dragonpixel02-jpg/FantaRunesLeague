export function playerPhoto(id) {
  const image = document.createElement('img');
  image.src = '/api/photo?id=' + id;
  image.alt = '';
  image.width = 36;
  image.height = 36;
  image.loading = 'lazy';
  image.className = 'player-photo';
  return image;
}
