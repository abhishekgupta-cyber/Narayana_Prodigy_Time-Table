import { LOGO_ASSET_SRC } from '../components/Logo';

let cachedLogoImage: HTMLImageElement | null = null;
let cachedLogoDataUrl: string | null = null;
let loadPromise: Promise<HTMLImageElement | null> | null = null;

export const preloadOfficialLogo = (): Promise<HTMLImageElement | null> => {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedLogoImage && cachedLogoImage.complete && cachedLogoImage.naturalWidth > 0) {
    return Promise.resolve(cachedLogoImage);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedLogoImage = img;
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          cachedLogoDataUrl = c.toDataURL('image/png');
        }
      } catch (e) {}
      resolve(img);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = LOGO_ASSET_SRC;
  });

  return loadPromise;
};

export const getCachedLogoImage = (): HTMLImageElement | null => cachedLogoImage;
export const getCachedLogoDataUrl = (): string | null => cachedLogoDataUrl;

if (typeof window !== 'undefined') {
  preloadOfficialLogo();
}
