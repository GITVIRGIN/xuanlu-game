import { cardArtwork } from './uiR5Assets.js';

// Render original image bytes through a clipped viewport. Shared by hand,
// rewards, deck inspection and the home style illustrations.
export function createCardArtwork(cardId, name, { className = '', lazy = true } = {}) {
  const art = cardArtwork(cardId);
  const window = document.createElement('div');
  window.className = `card-art-window ${className}`.trim();
  window.dataset.cardId = cardId;
  const crop = document.createElement('div');
  crop.className = 'card-art-crop';
  const image = document.createElement('img');
  image.className = 'card-art-source';
  image.alt = name;
  image.loading = lazy ? 'lazy' : 'eager';
  image.decoding = 'async';
  image.dataset.cardId = cardId;
  image.dataset.r5Art = art.url;
  image.dataset.artKind = art.kind;
  image.src = art.url;
  const region = art.region ?? { x: 0, y: 0, width: 1, height: 1 };
  crop.style.aspectRatio = String(art.aspectRatio ?? 16 / 9);
  image.style.width = `${100 / region.width}%`;
  image.style.height = `${100 / region.height}%`;
  image.style.left = `${-100 * region.x / region.width}%`;
  image.style.top = `${-100 * region.y / region.height}%`;
  image.onerror = () => {
    if (image.dataset.fallbackApplied) return;
    image.dataset.fallbackApplied = 'true';
    const notice = document.createElement('div');notice.className='art-unavailable';
    const title=document.createElement('strong'),message=document.createElement('span');
    title.textContent=name;message.textContent='画面未能载入';notice.append(title,message);
    notice.setAttribute('role','img');notice.setAttribute('aria-label',`${name}：画面未能载入，牌名与效果仍可查看。`);
    crop.replaceChildren(notice);window.dataset.artUnavailable='true';
  };
  crop.append(image); window.append(crop);
  return window;
}
